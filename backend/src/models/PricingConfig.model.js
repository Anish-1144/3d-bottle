const mongoose = require("mongoose");

/**
 * Single-document config for bottle pricing. Use findOne() and upsert.
 * Tiers: array of { min, max, price } for quantity-based bottle price.
 */
const pricingTierSchema = new mongoose.Schema(
  {
    min: { type: Number, required: true },
    max: { type: Number, required: true }, // Use Infinity as sentinel; store as Number or 0 for "no max"
    price: { type: Number, required: true },
  },
  { _id: false },
);

const pricingConfigSchema = new mongoose.Schema(
  {
    id: { type: String, default: "default", unique: true },
    // Quantity tiers: e.g. 300-570 -> 1.05, 600-870 -> 0.96, etc.
    tiers: [pricingTierSchema],
    // Cap color prices per bottle (white, black, blue, other)
    capPriceWhite: { type: Number, default: 0 },
    capPriceBlack: { type: Number, default: 0.05 },
    capPriceBlue: { type: Number, default: 0.08 },
    capPriceOther: { type: Number, default: 0.08 },
    // Packaging & minimums
    bottlesPerCase: { type: Number, default: 30 },
    minimumCases: { type: Number, default: 10 },
    shrinkWrapPerCase: { type: Number, default: 3 },
    setupFee: { type: Number, default: 75 },
    /** When true, storefront charges $0 setup fee (admin waiver); list price still from setupFee for display. */
    setupFeeWaived: { type: Boolean, default: false },
    // Shipping
    localDeliveryPrice: { type: Number, default: 50 },
    customCapMinQuantity: { type: Number, default: 3000 },
    // Box dimensions (cm) and weight per case (kg)
    boxLength: { type: Number, default: 40 },
    boxWidth: { type: Number, default: 25 },
    boxHeight: { type: Number, default: 20 },
    weightPerCase: { type: Number, default: 15 },
  },
  { timestamps: true },
);

module.exports = mongoose.model("PricingConfig", pricingConfigSchema);
