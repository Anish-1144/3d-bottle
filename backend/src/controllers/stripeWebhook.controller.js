const PendingCheckout = require("../models/PendingCheckout.model");
const Design = require("../models/Design.model");
const Cart = require("../models/Cart.model");
const { constructWebhookEvent } = require("../services/stripe.service");
const { fulfillCheckoutAfterPayment } = require("../services/checkoutFulfillment.service");

/**
 * Custom-label lines need label art on S3 before we auto-fulfill (same as client after upload).
 */
async function designsReadyForWebhookFulfillment(payload) {
  const items = Array.isArray(payload.items) ? payload.items : [];
  for (const item of items) {
    if (item.orderType === "company_label") continue;
    if (item?.design?.design_json?.isCompanyStandard === true) continue;
    const id = item.design_id;
    if (!id || String(id).startsWith("local-")) continue;
    const d = await Design.findById(id).select("label_image").lean();
    const url = d?.label_image ? String(d.label_image) : "";
    if (!url.startsWith("http")) {
      return false;
    }
  }
  return true;
}

/**
 * POST /api/webhooks/stripe — raw body only (mounted before express.json in app.js)
 */
async function handleStripeWebhook(req, res) {
  const whSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!whSecret) {
    console.warn("[Stripe Webhook] STRIPE_WEBHOOK_SECRET not set — webhook disabled");
    return res.status(503).send("Webhook not configured");
  }

  const sig = req.headers["stripe-signature"];
  if (!sig) {
    return res.status(400).send("Missing stripe-signature");
  }

  let event;
  try {
    event = constructWebhookEvent(req.body, sig, whSecret);
  } catch (err) {
    console.error("[Stripe Webhook] Signature verification failed:", err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  console.log("[Stripe Webhook] Event verified:", {
    id: event.id,
    type: event.type,
    livemode: event.livemode,
  });

  if (event.type !== "payment_intent.succeeded") {
    const body = {
      received: true,
      ok: true,
      outcome: "ignored_unhandled_event_type",
      eventType: event.type,
    };
    console.log("[Stripe Webhook] Response:", body);
    return res.json(body);
  }

  const pi = event.data.object;
  const paymentIntentId = pi.id;

  try {
    let pending = await PendingCheckout.findOne({ paymentIntentId });
    if (!pending && pi.metadata && pi.metadata.pending_checkout_id) {
      pending = await PendingCheckout.findById(pi.metadata.pending_checkout_id);
      if (pending) {
        pending.paymentIntentId = paymentIntentId;
        pending.status = "linked";
        await pending.save();
      }
    }

    if (!pending || !pending.payload) {
      const body = {
        received: true,
        ok: true,
        outcome: "no_pending_checkout",
        paymentIntentId,
        hint: "POST /api/checkout/pending must run before payment",
      };
      console.warn("[Stripe Webhook] Response:", body);
      return res.json(body);
    }

    const ready = await designsReadyForWebhookFulfillment(pending.payload);
    if (!ready) {
      const body = {
        received: true,
        ok: true,
        outcome: "deferred_waiting_for_s3_assets",
        paymentIntentId,
        hint: "Upload label art; client will POST /api/checkout/finalize",
      };
      console.warn("[Stripe Webhook] Response:", body);
      return res.json(body);
    }

    const result = await fulfillCheckoutAfterPayment(
      paymentIntentId,
      pending.payload,
    );

    if (result.alreadyCompleted) {
      const body = {
        received: true,
        ok: true,
        outcome: "already_fulfilled_idempotent",
        paymentIntentId,
        orderCount: result.orders?.length ?? 0,
      };
      console.log("[Stripe Webhook] Response:", body);
      return res.json(body);
    }

    await PendingCheckout.updateMany(
      { paymentIntentId },
      { $set: { status: "completed" } },
    );
    const email = pending.payload.formData?.email?.trim().toLowerCase();
    if (email) {
      try {
        const cart = await Cart.findOne({ email, is_completed: false });
        if (cart) {
          cart.is_completed = true;
          cart.is_abandoned = false;
          await cart.save();
        }
      } catch (cartErr) {
        console.warn("[Stripe Webhook] Cart update (non-fatal):", cartErr?.message);
      }
    }

    const body = {
      received: true,
      ok: true,
      outcome: "fulfilled",
      paymentIntentId,
      orderCount: result.orders?.length ?? 0,
    };
    console.log("[Stripe Webhook] Response:", body);
    return res.json(body);
  } catch (e) {
    console.error("[Stripe Webhook] Fulfillment error:", e);
    const body = {
      received: false,
      ok: false,
      outcome: "error",
      error: e.message || "Fulfillment failed",
    };
    console.error("[Stripe Webhook] Response:", body);
    return res.status(500).json(body);
  }
}

module.exports = { handleStripeWebhook };
