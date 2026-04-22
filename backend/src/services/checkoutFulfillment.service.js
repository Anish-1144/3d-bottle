const Order = require("../models/Order.model");
const { createOrderFromBody } = require("../controllers/order.controller");
const { saveShipment } = require("./shipping.service");
const { getPaymentIntentStatus, stripe } = require("./stripe.service");
const { HttpError } = require("../utils/HttpError");

/**
 * Server-side checkout fulfillment (same outcome as client calling createOrder per line).
 * Idempotent: if any order(s) already exist for this PaymentIntent, skips creating duplicates.
 *
 * @param {string} paymentIntentId
 * @param {object} payload - mirrors client sessionStorage / PendingCheckout.payload
 * @returns {Promise<{ ok: boolean, alreadyCompleted?: boolean, orders?: any[], error?: string }>}
 */
async function fulfillCheckoutAfterPayment(paymentIntentId, payload) {
  if (!paymentIntentId || typeof paymentIntentId !== "string") {
    throw new HttpError(400, "paymentIntentId is required");
  }

  const paymentStatus = await getPaymentIntentStatus(paymentIntentId);
  if (!paymentStatus || !paymentStatus.succeeded) {
    console.warn("[FulfillCheckout] PaymentIntent not ready or Stripe not configured:", {
      paymentIntentId,
      stripeConfigured: !!stripe,
      piStatus: paymentStatus?.status ?? null,
    });
    throw new HttpError(400, "Payment is not completed or could not be verified.");
  }

  const existing = await Order.find({
    stripe_payment_intent_id: paymentIntentId,
  }).lean();
  const orderItems = Array.isArray(payload.items) ? payload.items : [];
  const validItems = orderItems.filter(
    (item) =>
      item.design_id && !String(item.design_id).startsWith("local-"),
  );

  if (validItems.length === 0) {
    console.warn("[FulfillCheckout] No valid line items (need saved design_id, not local-*):", {
      paymentIntentId,
      itemCount: orderItems.length,
    });
    throw new HttpError(
      400,
      "No valid line items. Designs must be saved before checkout.",
    );
  }

  if (existing.length > 0) {
    console.log(
      "[FulfillCheckout] Orders already exist for PaymentIntent, skipping:",
      paymentIntentId,
      "count:",
      existing.length,
    );
    return {
      ok: true,
      alreadyCompleted: true,
      orders: existing,
    };
  }

  const finalFormData = payload.formData;
  const useShippingMethod = payload.shippingMethod || "pickup";
  const useSelectedCarrier = payload.selectedCarrier || null;
  const useAppliedCoupon = payload.appliedCoupon || null;
  const useNotes = (payload.notes || "").trim();
  const boxConfig = payload.boxConfig || {
    boxLength: 40,
    boxWidth: 25,
    boxHeight: 20,
    weightPerCase: 15,
    bottlesPerCase: 30,
  };

  let resolvedIsFirstOrder =
    payload.isFirstOrder !== undefined ? !!payload.isFirstOrder : true;
  const pricingSetupFee =
    typeof payload.pricingSetupFee === "number" && payload.pricingSetupFee >= 0
      ? payload.pricingSetupFee
      : 75;

  let savedShipmentData = null;
  if (useShippingMethod === "shipping" && useSelectedCarrier) {
    const totalQuantity = validItems.reduce(
      (sum, item) => sum + item.quantity,
      0,
    );
    const cases = Math.ceil(
      totalQuantity / (boxConfig.bottlesPerCase || 30),
    );
    const totalWeight = Math.ceil(cases * boxConfig.weightPerCase);
    const saveShipmentRequest = {
      ShipmentCustomers: [
        {
          CustomerId: 0,
          Name: finalFormData.full_name || finalFormData.company_name,
          Address: finalFormData.address,
          CityId: finalFormData.cityId,
          StateId: finalFormData.stateId,
          countryId: finalFormData.countryId,
          PostalCode: finalFormData.postalCode,
          Email: finalFormData.email,
          Phone: String(finalFormData.phone || "")
            .replace(/\D/g, "")
            .slice(0, 10),
          IsShipFrom: false,
          IsBillTo: false,
        },
      ],
      ShipmentItems: [
        {
          Quantity: cases,
          Width: boxConfig.boxWidth,
          Length: boxConfig.boxLength,
          Height: boxConfig.boxHeight,
          Weight: totalWeight,
          IsStackable: true,
          IsDangerous: false,
          ShipmentContainsDGItems: [],
        },
      ],
      SelectedCarrier: useSelectedCarrier,
      PONumber: `ORDER-${Date.now()}`,
      ReferenceNumber: `BOTTLE-LABEL-${Date.now()}`,
      IsImperial: false,
    };
    const saveResult = await saveShipment(saveShipmentRequest);
    // shipping.service saveShipment returns { success, data, error } — not SmartT's raw Success/ShipmentResponse
    if (!saveResult.success || !saveResult.data) {
      throw new HttpError(
        400,
        saveResult.error || "Failed to save shipment.",
      );
    }
    savedShipmentData = saveResult.data;
  }

  const hasCustomInOrder = validItems.some(
    (it) =>
      it.orderType !== "company_label" &&
      it?.design?.design_json?.isCompanyStandard !== true,
  );

  let setupGross;
  if (payload.checkoutSetupFeeNominal != null) {
    setupGross = Number(payload.checkoutSetupFeeNominal) || 0;
  } else if (resolvedIsFirstOrder && hasCustomInOrder) {
    setupGross = payload.setupFeeWaived ? 0 : pricingSetupFee;
  } else {
    setupGross = 0;
  }

  let setupAllocatedToFirstCustom = setupGross;
  if (
    useAppliedCoupon?.discount_type === "waive_setup_fee" &&
    setupGross > 0
  ) {
    setupAllocatedToFirstCustom = Math.max(
      0,
      setupGross - (useAppliedCoupon.discount_amount || 0),
    );
  }

  const firstCustomIdx = validItems.findIndex(
    (it) =>
      it.orderType !== "company_label" &&
      it?.design?.design_json?.isCompanyStandard !== true,
  );

  const fullDiscount = useAppliedCoupon?.discount_amount ?? 0;
  const created = [];

  for (let index = 0; index < validItems.length; index++) {
    const item = validItems[index];
    const couponDiscountForThisOrder = index === 0 ? fullDiscount : 0;
    const setupOnThisLine =
      firstCustomIdx === index ? setupAllocatedToFirstCustom : 0;

    const order = await createOrderFromBody({
      design_id: item.design_id,
      quantity: item.quantity,
      total_price: item.price + setupOnThisLine,
      shipping_address: finalFormData,
      shipping_method: useShippingMethod,
      selectedCarrier:
        useShippingMethod === "shipping" ? useSelectedCarrier : null,
      savedShipment: savedShipmentData,
      payment_intent_id: paymentIntentId,
      order_type:
        item.orderType === "company_label" ||
        item?.design?.design_json?.isCompanyStandard === true
          ? "company_label"
          : "custom_label",
      ...(useNotes && { notes: useNotes }),
      ...(useAppliedCoupon && {
        coupon_code: useAppliedCoupon.code,
        coupon_discount: couponDiscountForThisOrder,
      }),
    });
    created.push(order);
  }

  return { ok: true, orders: created };
}

module.exports = { fulfillCheckoutAfterPayment };
