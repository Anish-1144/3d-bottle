/**
 * Pricing utility for custom labeled 500ml bottles
 * Based on client requirements:
 * - Minimum order: 1 case (30 bottles)
 * - Pricing tiers based on quantity
 * - Cap color pricing (white free, black $0.05, blue/others $0.08)
 * - One-time setup fee: $75 for custom label (first order only, charged at checkout)
 * - Poly Shrink (required): ~$3.00 per case of 30 — packaging (poly wrap or box) required per bottle
 * - Shipping: Pick-up free, Local Scheduled Delivery $50
 */

export const BOTTLES_PER_CASE = 30;
export const MINIMUM_CASES = 1;
export const MINIMUM_BOTTLES = MINIMUM_CASES * BOTTLES_PER_CASE; // 30
/** Minimum quantity when customer chooses a custom cap colour (not White, Black, Blue, Orange, Purple). */
export const CUSTOM_CAP_MIN_QUANTITY = 3000;

/** One-time setup fee for custom labeled bottles (first order per customer email; not charged for standard company label). */
export const SETUP_FEE = 75;
/** Poly Shrink — required packaging; ~$3.00 per case. */
export const SHRINK_WRAP_PER_CASE = 3;

/** Flat price per bottle for the company standard (Emerald Water) label — not volume-tiered. */
export const STANDARD_LABEL_BOTTLE_PRICE = 0.8;

/** True when the cart line is the standard company label (not custom artwork). */
export function isCompanyStandardLabelOrder(
  item:
    | {
        orderType?: string;
        design?: { design_json?: { isCompanyStandard?: boolean } };
      }
    | null
    | undefined,
): boolean {
  if (!item) return false;
  return (
    item.orderType === "company_label" ||
    item.design?.design_json?.isCompanyStandard === true
  );
}

export const SHIPPING_OPTIONS = {
  PICKUP: { name: "Pick-up (Free)", price: 0 },
  LOCAL_DELIVERY: { name: "Local Delivery (Regina, SK)", price: 50 },
  SHIPPING: { name: "Shipping (Quote Required)", price: 0 }, // Price calculated separately
};

/** Regina, SK postal codes start with S4. Used to validate Local Delivery eligibility. */
export const REGINA_POSTAL_PREFIX = "S4";
export function isReginaPostalCode(postalCode: string): boolean {
  const normalized = (postalCode || "").trim().toUpperCase().replace(/\s/g, "");
  return normalized.length >= 2 && normalized.startsWith(REGINA_POSTAL_PREFIX);
}

export type CapColor = "white" | "black" | "blue" | "other";
export type ShippingMethod = "pickup" | "local_delivery" | "shipping";

/** Company-provided native cap colours only. Any other hex = custom. */
export const NATIVE_CAP_HEX = {
  white: "#FFFFFF",
  black: "#000000",
  blue: "#0000FF",
  orange: "#FFA500",
  purple: "#9370DB",
} as const;

const NATIVE_HEX_NORMALIZED = new Set([
  "ffffff",
  "fff",
  "000000",
  "000",
  "0000ff",
  "ffa500",
  "9370db",
]);

/** All 5 native colours use min 30. Only custom (non-native) hex uses min 3000. */
const BASE_HEX_NORMALIZED = NATIVE_HEX_NORMALIZED;

/**
 * Get price per bottle based on quantity
 */
export function getBottlePrice(quantity: number): number {
  if (quantity >= 1500) {
    // Pallet (1,500)
    return 0.9;
  } else if (quantity >= 900) {
    // 900 - 1,470
    return 0.94;
  } else if (quantity >= 600) {
    // 600 - 870
    return 0.96;
  } else if (quantity >= 300) {
    // 300 - 570
    return 1.05;
  } else if (quantity >= 30) {
    // 30 - 270 (1-9 cases)
    return 2.5;
  } else {
    // Below minimum - return highest price as fallback
    return 2.5;
  }
}

/**
 * Map hex to CapColor. Only the 5 native hexes map to white/black/blue; orange & purple → 'other'; everything else → custom ('other').
 * Native: White #FFFFFF, Black #000000, Blue #0000FF, Orange #FFA500, Purple #9370DB.
 */
export function hexToCapColor(hexColor: string): CapColor {
  const normalized = (hexColor || "").replace("#", "").toLowerCase().trim();
  if (!normalized) return "white";

  if (normalized === "ffffff" || normalized === "fff") return "white";
  if (normalized === "000000" || normalized === "000") return "black";
  if (normalized === "0000ff") return "blue";
  if (normalized === "ffa500" || normalized === "9370db") return "other"; // native orange/purple (min 30 like other natives)

  return "other"; // any other hex = custom (min 3000)
}

/**
 * Get cap color price per bottle
 */
export function getCapColorPrice(capColor: CapColor): number {
  switch (capColor) {
    case "white":
      return 0; // White caps are free
    case "black":
      return 0.05;
    case "blue":
    case "other":
      return 0.08;
    default:
      return 0;
  }
}

/**
 * Get cap color price from hex color
 */
export function getCapColorPriceFromHex(hexColor: string): number {
  const capColor = hexToCapColor(hexColor);
  return getCapColorPrice(capColor);
}

/**
 * Calculate total price for an order
 */
export interface OrderPricing {
  quantity: number;
  capColor: CapColor;
  shrinkWrap: boolean;
  shippingMethod: ShippingMethod;
  hasSetupFee: boolean; // Whether to include setup fee (first order or new design)
  /** Standard company label: uses {@link STANDARD_LABEL_BOTTLE_PRICE} per bottle instead of volume tiers. */
  isCompanyStandardLabel?: boolean;
}

export function calculateOrderPrice(pricing: OrderPricing): {
  bottlePrice: number;
  capPrice: number;
  shrinkWrapPrice: number;
  setupFee: number;
  shippingPrice: number;
  subtotal: number;
  total: number;
  breakdown: {
    bottles: number;
    caps: number;
    shrinkWrap: number;
    setupFee: number;
    shipping: number;
  };
} {
  const {
    quantity,
    capColor,
    shrinkWrap,
    shippingMethod,
    hasSetupFee,
    isCompanyStandardLabel,
  } = pricing;

  // Calculate number of cases
  const cases = Math.ceil(quantity / BOTTLES_PER_CASE);

  // Base bottle price (standard label = flat rate; custom = volume tiers)
  const bottlePricePerUnit = isCompanyStandardLabel
    ? STANDARD_LABEL_BOTTLE_PRICE
    : getBottlePrice(quantity);
  const bottleTotal = quantity * bottlePricePerUnit;

  // Cap color price
  const capPricePerUnit = getCapColorPrice(capColor);
  const capTotal = quantity * capPricePerUnit;

  // Shrink wrap (if selected)
  const shrinkWrapTotal = shrinkWrap ? cases * SHRINK_WRAP_PER_CASE : 0;

  // Setup fee (only with custom label; never for standard company label)
  const setupFeeTotal = hasSetupFee && !isCompanyStandardLabel ? SETUP_FEE : 0;

  // Shipping
  let shippingTotal = 0;
  if (shippingMethod === "local_delivery") {
    shippingTotal = SHIPPING_OPTIONS.LOCAL_DELIVERY.price;
  } else if (shippingMethod === "shipping") {
    // Shipping quotes obtained separately
    shippingTotal = 0;
  } else {
    // Pickup is free
    shippingTotal = 0;
  }

  // Subtotal (before shipping)
  const subtotal = bottleTotal + capTotal + shrinkWrapTotal + setupFeeTotal;

  // Total (including shipping)
  const total = subtotal + shippingTotal;

  return {
    bottlePrice: bottlePricePerUnit,
    capPrice: capPricePerUnit,
    shrinkWrapPrice: shrinkWrap ? SHRINK_WRAP_PER_CASE : 0,
    setupFee: setupFeeTotal,
    shippingPrice: shippingTotal,
    subtotal,
    total,
    breakdown: {
      bottles: bottleTotal,
      caps: capTotal,
      shrinkWrap: shrinkWrapTotal,
      setupFee: setupFeeTotal,
      shipping: shippingTotal,
    },
  };
}

/**
 * Get pricing tier information for display
 */
export function getPricingTiers() {
  return [
    { min: 30, max: 270, price: 2.5, label: "30 - 270 bottles" },
    { min: 300, max: 570, price: 1.05, label: "300 - 570 bottles" },
    { min: 600, max: 870, price: 0.96, label: "600 - 870 bottles" },
    { min: 900, max: 1470, price: 0.94, label: "900 - 1,470 bottles" },
    { min: 1500, max: Infinity, price: 0.9, label: "Pallet (1,500+)" },
  ];
}

/**
 * Get cap color options with pricing
 */
export function getCapColorOptions(): Array<{
  value: CapColor;
  label: string;
  price: number;
}> {
  return [
    { value: "white", label: "White (Free)", price: 0 },
    { value: "black", label: "Black (+$0.05/bottle)", price: 0.05 },
    { value: "blue", label: "Blue (+$0.08/bottle)", price: 0.08 },
    { value: "other", label: "Other Colors (+$0.08/bottle)", price: 0.08 },
  ];
}

/** True only for the 5 company-provided native colours (White, Black, Blue, Orange, Purple). */
export function isNativeCapColorHex(hex: string | undefined): boolean {
  if (!hex || typeof hex !== "string") return false;
  const normalized = hex.replace("#", "").toLowerCase().trim();
  return NATIVE_HEX_NORMALIZED.has(normalized);
}

/** All 5 native cap colours get min 30. Only custom (non-native) hex gets min 3000. */
export function isBaseCapColorHex(hex: string | undefined): boolean {
  if (!hex || typeof hex !== "string") return false;
  const normalized = hex.replace("#", "").toLowerCase().trim();
  return BASE_HEX_NORMALIZED.has(normalized);
}

/** @deprecated Use isNativeCapColorHex. True only for the 5 native cap hexes. */
export function isStandardCapColorHex(hex: string | undefined): boolean {
  return isNativeCapColorHex(hex);
}
