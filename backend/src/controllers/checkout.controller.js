const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const PendingCheckout = require("../models/PendingCheckout.model");
const Cart = require("../models/Cart.model");
const { fulfillCheckoutAfterPayment } = require("../services/checkoutFulfillment.service");

/**
 * POST /api/checkout/pending
 * Body: { payload: object } — full checkout snapshot for server-side finalize / webhook recovery.
 */
const savePendingCheckout = async (req, res) => {
  try {
    const { payload } = req.body || {};
    if (!payload || typeof payload !== "object") {
      return res.status(400).json({ message: "payload is required" });
    }
    const doc = await PendingCheckout.create({
      payload,
      status: "draft",
    });
    return res.status(201).json({
      success: true,
      pendingId: doc._id.toString(),
      id: doc._id.toString(),
    });
  } catch (err) {
    console.error("[Checkout] savePendingCheckout:", err);
    return res.status(500).json({ message: err.message || "Failed to save pending checkout" });
  }
};

/**
 * PATCH /api/checkout/pending/:id/link
 * Body: { paymentIntentId: string }
 */
const linkPendingCheckout = async (req, res) => {
  try {
    const { id } = req.params;
    const { paymentIntentId } = req.body || {};
    if (!paymentIntentId || typeof paymentIntentId !== "string") {
      return res.status(400).json({ message: "paymentIntentId is required" });
    }
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid pending id" });
    }
    const doc = await PendingCheckout.findByIdAndUpdate(
      id,
      { paymentIntentId, status: "linked" },
      { new: true },
    );
    if (!doc) {
      return res.status(404).json({ message: "Pending checkout not found" });
    }
    return res.json({ success: true, pending: { id: doc._id.toString(), paymentIntentId: doc.paymentIntentId } });
  } catch (err) {
    console.error("[Checkout] linkPendingCheckout:", err);
    return res.status(500).json({ message: err.message || "Failed to link pending checkout" });
  }
};

/**
 * POST /api/checkout/finalize
 * Body: { paymentIntentId: string, payload?: object }
 * If payload omitted, loads from PendingCheckout by paymentIntentId.
 * Call after payment succeeds and after client uploads design images to S3 (IndexedDB flow).
 */
const finalizeCheckout = async (req, res) => {
  try {
    const { paymentIntentId, payload: bodyPayload } = req.body || {};
    if (!paymentIntentId) {
      console.warn("[Checkout] finalizeCheckout 400: missing paymentIntentId");
      return res.status(400).json({ message: "paymentIntentId is required" });
    }

    let payload = bodyPayload;
    if (!payload) {
      const pending = await PendingCheckout.findOne({
        paymentIntentId,
      }).maxTimeMS(10000);
      if (!pending) {
        console.warn(
          "[Checkout] finalizeCheckout 404: no PendingCheckout for paymentIntentId:",
          paymentIntentId,
        );
        return res.status(404).json({
          message:
            "No saved checkout found for this payment. Try again from checkout or contact support with your payment receipt.",
        });
      }
      payload = pending.payload;
    }

    const result = await fulfillCheckoutAfterPayment(paymentIntentId, payload);

    await PendingCheckout.updateMany(
      { paymentIntentId },
      { $set: { status: "completed" } },
    );

    const email = payload.formData?.email?.trim().toLowerCase();
    if (email) {
      try {
        const cart = await Cart.findOne({
          email,
          is_completed: false,
        });
        if (cart) {
          cart.is_completed = true;
          cart.is_abandoned = false;
          cart.items = [];
          await cart.save();
        }
      } catch (e) {
        console.warn("[Checkout] mark cart completed (non-fatal):", e?.message);
      }
    }

    /** Same shape as POST /auth/verify-otp — lets the client open /orders without a second OTP after payment. */
    let orderAccessToken = null;
    if (email && process.env.JWT_SECRET) {
      try {
        orderAccessToken = jwt.sign(
          { email, type: "order_access" },
          process.env.JWT_SECRET,
          { expiresIn: "5d" },
        );
      } catch (e) {
        console.warn("[Checkout] orderAccessToken (non-fatal):", e?.message);
      }
    }

    return res.json({
      success: true,
      alreadyCompleted: !!result.alreadyCompleted,
      orders: result.orders || [],
      ...(orderAccessToken ? { orderAccessToken } : {}),
    });
  } catch (err) {
    if (err.name === "HttpError") {
      const pi = req.body?.paymentIntentId;
      const logLine = {
        route: "POST /api/checkout/finalize",
        status: err.status,
        paymentIntentId: pi,
        message: err.message,
      };
      if (err.status >= 500) {
        console.error("[Checkout] finalizeCheckout HttpError:", logLine);
      } else {
        console.warn("[Checkout] finalizeCheckout HttpError:", logLine);
      }
      return res.status(err.status).json({ message: err.message });
    }
    console.error("[Checkout] finalizeCheckout:", err);
    return res.status(500).json({ message: err.message || "Finalize failed" });
  }
};

module.exports = {
  savePendingCheckout,
  linkPendingCheckout,
  finalizeCheckout,
};
