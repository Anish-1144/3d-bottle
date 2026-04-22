const PricingConfig = require("../models/PricingConfig.model");

const DEFAULT_TIERS = [
  { min: 30, max: 270, price: 2.5 },
  { min: 300, max: 570, price: 1.05 },
  { min: 600, max: 870, price: 0.96 },
  { min: 900, max: 1470, price: 0.94 },
  { min: 1500, max: 999999, price: 0.9 },
];

const DEFAULT_CONFIG = {
  tiers: DEFAULT_TIERS,
  capPriceWhite: 0,
  capPriceBlack: 0.05,
  capPriceBlue: 0.08,
  capPriceOther: 0.08,
  bottlesPerCase: 30,
  minimumCases: 1,
  shrinkWrapPerCase: 3,
  setupFee: 75,
  setupFeeWaived: false,
  localDeliveryPrice: 50,
  customCapMinQuantity: 3000,
  boxLength: 40,
  boxWidth: 25,
  boxHeight: 20,
  weightPerCase: 15,
};

function toResponse(doc) {
  if (!doc) {
    return {
      tiers: DEFAULT_CONFIG.tiers,
      capPriceWhite: DEFAULT_CONFIG.capPriceWhite,
      capPriceBlack: DEFAULT_CONFIG.capPriceBlack,
      capPriceBlue: DEFAULT_CONFIG.capPriceBlue,
      capPriceOther: DEFAULT_CONFIG.capPriceOther,
      bottlesPerCase: DEFAULT_CONFIG.bottlesPerCase,
      minimumCases: DEFAULT_CONFIG.minimumCases,
      shrinkWrapPerCase: DEFAULT_CONFIG.shrinkWrapPerCase,
      setupFee: DEFAULT_CONFIG.setupFee,
      isWaived: false,
      localDeliveryPrice: DEFAULT_CONFIG.localDeliveryPrice,
      customCapMinQuantity: DEFAULT_CONFIG.customCapMinQuantity,
      boxLength: DEFAULT_CONFIG.boxLength,
      boxWidth: DEFAULT_CONFIG.boxWidth,
      boxHeight: DEFAULT_CONFIG.boxHeight,
      weightPerCase: DEFAULT_CONFIG.weightPerCase,
    };
  }
  return {
    tiers: doc.tiers && doc.tiers.length ? doc.tiers : DEFAULT_TIERS,
    capPriceWhite: doc.capPriceWhite ?? DEFAULT_CONFIG.capPriceWhite,
    capPriceBlack: doc.capPriceBlack ?? DEFAULT_CONFIG.capPriceBlack,
    capPriceBlue: doc.capPriceBlue ?? DEFAULT_CONFIG.capPriceBlue,
    capPriceOther: doc.capPriceOther ?? DEFAULT_CONFIG.capPriceOther,
    bottlesPerCase: doc.bottlesPerCase ?? DEFAULT_CONFIG.bottlesPerCase,
    minimumCases: doc.minimumCases ?? DEFAULT_CONFIG.minimumCases,
    shrinkWrapPerCase:
      doc.shrinkWrapPerCase ?? DEFAULT_CONFIG.shrinkWrapPerCase,
    setupFee: doc.setupFee ?? DEFAULT_CONFIG.setupFee,
    isWaived: doc.setupFeeWaived === true,
    localDeliveryPrice:
      doc.localDeliveryPrice ?? DEFAULT_CONFIG.localDeliveryPrice,
    customCapMinQuantity:
      doc.customCapMinQuantity ?? DEFAULT_CONFIG.customCapMinQuantity,
    boxLength: doc.boxLength ?? DEFAULT_CONFIG.boxLength,
    boxWidth: doc.boxWidth ?? DEFAULT_CONFIG.boxWidth,
    boxHeight: doc.boxHeight ?? DEFAULT_CONFIG.boxHeight,
    weightPerCase: doc.weightPerCase ?? DEFAULT_CONFIG.weightPerCase,
  };
}

/**
 * GET /api/pricing — public, returns current pricing config for storefront
 */
async function getPublicPricing(req, res) {
  try {
    const doc = await PricingConfig.findOne({ id: "default" });
    return res.json({ success: true, config: toResponse(doc) });
  } catch (err) {
    console.error("[Pricing] getPublicPricing error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * GET /api/admin/pricing — admin only, same as public (for editing)
 */
async function getAdminPricing(req, res) {
  try {
    const doc = await PricingConfig.findOne({ id: "default" });
    return res.json({ success: true, config: toResponse(doc) });
  } catch (err) {
    console.error("[Pricing] getAdminPricing error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * PUT /api/admin/pricing — admin only, update pricing config
 */
async function updateAdminPricing(req, res) {
  try {
    const body = req.body || {};
    const tiers = Array.isArray(body.tiers) ? body.tiers : undefined;
    const update = {};
    if (tiers && tiers.length) {
      update.tiers = tiers.map((t) => ({
        min: Number(t.min),
        max:
          t.max === Infinity || t.max === "Infinity" ? 999999 : Number(t.max),
        price: Number(t.price),
      }));
    }
    if (typeof body.capPriceWhite === "number")
      update.capPriceWhite = body.capPriceWhite;
    if (typeof body.capPriceBlack === "number")
      update.capPriceBlack = body.capPriceBlack;
    if (typeof body.capPriceBlue === "number")
      update.capPriceBlue = body.capPriceBlue;
    if (typeof body.capPriceOther === "number")
      update.capPriceOther = body.capPriceOther;
    if (typeof body.bottlesPerCase === "number")
      update.bottlesPerCase = body.bottlesPerCase;
    if (typeof body.minimumCases === "number")
      update.minimumCases = body.minimumCases;
    if (typeof body.shrinkWrapPerCase === "number")
      update.shrinkWrapPerCase = body.shrinkWrapPerCase;
    if (typeof body.setupFee === "number") update.setupFee = body.setupFee;
    if (typeof body.setupFeeWaived === "boolean")
      update.setupFeeWaived = body.setupFeeWaived;
    if (typeof body.isWaived === "boolean")
      update.setupFeeWaived = body.isWaived;
    if (typeof body.localDeliveryPrice === "number")
      update.localDeliveryPrice = body.localDeliveryPrice;
    if (typeof body.customCapMinQuantity === "number")
      update.customCapMinQuantity = body.customCapMinQuantity;
    if (typeof body.boxLength === "number") update.boxLength = body.boxLength;
    if (typeof body.boxWidth === "number") update.boxWidth = body.boxWidth;
    if (typeof body.boxHeight === "number") update.boxHeight = body.boxHeight;
    if (typeof body.weightPerCase === "number")
      update.weightPerCase = body.weightPerCase;

    const doc = await PricingConfig.findOneAndUpdate(
      { id: "default" },
      { $set: { ...update, id: "default" } },
      { new: true, upsert: true, runValidators: true },
    );
    return res.json({ success: true, config: toResponse(doc) });
  } catch (err) {
    console.error("[Pricing] updateAdminPricing error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
}

module.exports = {
  getPublicPricing,
  getAdminPricing,
  updateAdminPricing,
};
