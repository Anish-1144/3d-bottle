"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore, useCartStore, useDesignStore } from "@/lib/store";
import { designAPI } from "@/lib/api";
import {
  BOTTLES_PER_CASE,
  MINIMUM_BOTTLES,
  CUSTOM_CAP_MIN_QUANTITY,
  NATIVE_CAP_HEX,
  calculateOrderPrice,
  isCompanyStandardLabelOrder,
  getCapColorOptions,
  hexToCapColor,
  isBaseCapColorHex,
  isNativeCapColorHex,
  type CapColor,
  type ShippingMethod,
} from "@/lib/pricing";
import ThemeSelect from "@/components/ui/ThemeSelect";

/** Swatch hex for cap type when no hex stored. Uses company native colours only. */
function getCapColorSwatch(capColor: CapColor): string {
  switch (capColor) {
    case "white":
      return NATIVE_CAP_HEX.white;
    case "black":
      return NATIVE_CAP_HEX.black;
    case "blue":
      return NATIVE_CAP_HEX.blue;
    case "other":
      return "#6b7280";
    default:
      return NATIVE_CAP_HEX.white;
  }
}

/** Display names only for the 5 company-provided native colours. Any other hex = Custom. */
const NATIVE_CAP_NAMES: Record<string, string> = {
  "#ffffff": "White",
  "#fff": "White",
  "#000000": "Black",
  "#000": "Black",
  "#0000ff": "Blue",
  "#ffa500": "Orange",
  "#9370db": "Purple",
};

/** Get display label for cap colour. Native colours show name; any other hex = "Custom". */
function getCapColorDisplayLabel(
  hex: string | undefined,
  capColorType: CapColor,
): string {
  if (!hex) {
    const option = getCapColorOptions().find((o) => o.value === capColorType);
    return option?.label ?? "White (Free)";
  }
  const withHash = `#${hex.replace("#", "").toLowerCase()}`;
  const name = NATIVE_CAP_NAMES[withHash];
  if (name === "White") return "White (Free)";
  if (name === "Black") return "Black (+$0.05/bottle)";
  if (name === "Blue" || name === "Orange" || name === "Purple")
    return `${name} (+$0.08/bottle)`;
  return "Custom (+$0.08/bottle)";
}

/** True only for the 5 company-provided native colours (White, Black, Blue, Orange, Purple). */
function isNativeCapColor(
  hex: string | undefined,
  capColorType: CapColor,
): boolean {
  if (!hex)
    return (
      capColorType === "white" ||
      capColorType === "black" ||
      capColorType === "blue"
    );
  return isNativeCapColorHex(hex);
}

/** True for all 5 native colours (min 30). False only for custom (non-native) hex (min 3000, message, dropdown). */
function isBaseCapColor(
  hex: string | undefined,
  capColorType: CapColor,
): boolean {
  if (!hex)
    return (
      capColorType === "white" ||
      capColorType === "black" ||
      capColorType === "blue"
    );
  return isBaseCapColorHex(hex);
}

/** Get cap colour type from design (saved in design_json when user selects in cap colour panel). */
function getCapColorFromDesign(
  design: { design_json?: { capColor?: string } } | null,
): CapColor {
  const hex = design?.design_json?.capColor;
  if (hex && typeof hex === "string") return hexToCapColor(hex);
  return "white";
}

/** Get actual cap colour hex from design for display in cart. */
function getCapColorHexFromDesign(
  design: { design_json?: { capColor?: string } } | null,
): string | undefined {
  const hex = design?.design_json?.capColor;
  if (hex && typeof hex === "string")
    return hex.startsWith("#") ? hex : `#${hex}`;
  return undefined;
}

/** Min quantity: 300 for all 5 native colours; 3000 only for custom (non-native) cap. */
function getMinQuantityForItem(item: {
  capColor?: CapColor;
  capColorHex?: string;
  design?: { design_json?: { capColor?: string } };
}): number {
  const hex =
    item.capColorHex ??
    (item.design?.design_json?.capColor
      ? String(item.design.design_json.capColor).startsWith("#")
        ? item.design.design_json.capColor
        : `#${item.design.design_json.capColor}`
      : undefined);
  return isBaseCapColor(hex, item.capColor || "white")
    ? MINIMUM_BOTTLES
    : CUSTOM_CAP_MIN_QUANTITY;
}

/** Options for changing cap colour in cart. Uses company native hex codes only. */
const CART_CAP_OPTIONS: Array<{
  value: string;
  label: string;
  capColor: CapColor;
  hex: string;
}> = [
  {
    value: "white",
    label: "White (Free)",
    capColor: "white",
    hex: NATIVE_CAP_HEX.white,
  },
  {
    value: "black",
    label: "Black (+$0.05/bottle)",
    capColor: "black",
    hex: NATIVE_CAP_HEX.black,
  },
  {
    value: "blue",
    label: "Blue (+$0.08/bottle)",
    capColor: "blue",
    hex: NATIVE_CAP_HEX.blue,
  },
  {
    value: "orange",
    label: "Orange (+$0.08/bottle)",
    capColor: "other",
    hex: NATIVE_CAP_HEX.orange,
  },
  {
    value: "purple",
    label: "Purple (+$0.08/bottle)",
    capColor: "other",
    hex: NATIVE_CAP_HEX.purple,
  },
];

const isCompanyLabelItem = isCompanyStandardLabelOrder;
const STANDARD_BOTTLE_IMAGES = [
  "/standerd-bottle.png",
  "/standerd.png",
  "/sample1.png",
  "/sample2.png",
];

export default function CartPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { items, updateQuantity, removeFromCart, addToCart, setItems } =
    useCartStore();
  const { currentDesign } = useDesignStore();
  const [designs, setDesigns] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [standardPreviewIndex, setStandardPreviewIndex] = useState<
    Record<string, number>
  >({});

  useEffect(() => {
    // Load saved designs if user is logged in, otherwise just handle current design
    loadDesigns();
  }, [user, router, currentDesign]);

  /** Landing “Order with our label” → cart with ?flow=company-label (skip design editor). */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("flow") !== "company-label") return;

    let cancelled = false;
    (async () => {
      try {
        const design = await designAPI.getCompanyStandardDesign();
        if (cancelled || !design?._id) return;
        const id = String(design._id);
        const { items, addToCart } = useCartStore.getState();
        const hasCompanyLine = items.some(
          (i) =>
            i.orderType === "company_label" ||
            i.design?.design_json?.isCompanyStandard,
        );
        if (!hasCompanyLine) {
          const pricing = calculateOrderPrice({
            quantity: MINIMUM_BOTTLES,
            capColor: "white",
            shrinkWrap: true,
            shippingMethod: "pickup",
            hasSetupFee: false,
            isCompanyStandardLabel: true,
          });
          addToCart({
            design_id: id,
            design: {
              _id: design._id,
              design_json: design.design_json,
              label_image: design.label_image ?? "",
              print_pdf: design.print_pdf ?? "",
              bottle_snapshot: design.bottle_snapshot ?? "",
              is_draft: design.is_draft,
            },
            quantity: MINIMUM_BOTTLES,
            price: pricing.subtotal,
            capColor: "white",
            capColorHex: NATIVE_CAP_HEX.white,
            shrinkWrap: true,
            orderType: "company_label",
          });
          setSelectedItems((prev) => new Set(prev).add(id));
        }
      } catch (e) {
        console.error(e);
        alert("Could not start an order with our label. Please try again.");
      } finally {
        if (!cancelled) {
          window.history.replaceState(null, "", window.location.pathname);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Initialize all items as selected by default
  useEffect(() => {
    if (items.length > 0 && selectedItems.size === 0) {
      setSelectedItems(new Set(items.map((item) => item.design_id)));
    }
  }, [items]);

  // Enforce min quantity: 30 for native cap colours, 3000 for custom (non-native) cap
  useEffect(() => {
    let changed = false;
    const nextItems = items.map((item) => {
      const minQty = getMinQuantityForItem(item);
      if (item.quantity < minQty) {
        changed = true;
        const pricing = calculateOrderPrice({
          quantity: minQty,
          capColor: item.capColor || "white",
          shrinkWrap: true,
          shippingMethod: "pickup",
          hasSetupFee: false,
          isCompanyStandardLabel: isCompanyLabelItem(item),
        });
        return { ...item, quantity: minQty, price: pricing.subtotal };
      }
      return item;
    });
    if (changed) setItems(nextItems);
  }, [items, setItems]);

  const loadDesigns = async () => {
    if (!user) {
      // If not logged in, just use current design if available
      if (
        currentDesign &&
        !items.find((i) => i.design_id === currentDesign._id)
      ) {
        const capColor = getCapColorFromDesign(currentDesign);
        const capColorHex = getCapColorHexFromDesign(currentDesign);
        const needsMin3000 = !isBaseCapColor(capColorHex, capColor);
        const initialQty = needsMin3000
          ? CUSTOM_CAP_MIN_QUANTITY
          : MINIMUM_BOTTLES;
        const pricing = calculateOrderPrice({
          quantity: initialQty,
          capColor,
          shrinkWrap: true,
          shippingMethod: "pickup",
          hasSetupFee: false,
        });
        addToCart({
          design_id: currentDesign._id!,
          design: currentDesign,
          quantity: initialQty,
          price: pricing.subtotal,
          capColor,
          capColorHex,
          shrinkWrap: true,
        });
      }
      return;
    }

    try {
      const savedDesigns = await designAPI.getDesigns();
      setDesigns(savedDesigns);

      // If there's a current design and it's not in cart, add it
      if (
        currentDesign &&
        !items.find((i) => i.design_id === currentDesign._id)
      ) {
        const capColor = getCapColorFromDesign(currentDesign);
        const capColorHex = getCapColorHexFromDesign(currentDesign);
        const needsMin3000 = !isBaseCapColor(capColorHex, capColor);
        const initialQty = needsMin3000
          ? CUSTOM_CAP_MIN_QUANTITY
          : MINIMUM_BOTTLES;
        const pricing = calculateOrderPrice({
          quantity: initialQty,
          capColor,
          shrinkWrap: true,
          shippingMethod: "pickup",
          hasSetupFee: false,
        });
        addToCart({
          design_id: currentDesign._id!,
          design: currentDesign,
          quantity: initialQty,
          price: pricing.subtotal,
          capColor,
          capColorHex,
          shrinkWrap: true,
        });
      }
    } catch (error) {
      console.error("Error loading designs:", error);
    }
  };

  const handleQuantityChange = (designId: string, quantity: number) => {
    const item = items.find((i) => i.design_id === designId);
    if (!item) return;
    const minQty = getMinQuantityForItem(item);
    const clampedQty = quantity < minQty ? minQty : quantity;
    if (clampedQty !== quantity && quantity < minQty) {
      alert(
        `Minimum quantity is ${minQty.toLocaleString()} bottles for this cap colour.`,
      );
    }
    updateQuantity(designId, clampedQty);
    const pricing = calculateOrderPrice({
      quantity: clampedQty,
      capColor: item.capColor || "white",
      shrinkWrap: true,
      shippingMethod: "pickup",
      hasSetupFee: false,
      isCompanyStandardLabel: isCompanyLabelItem(item),
    });
    const updatedItems = items.map((i) =>
      i.design_id === designId
        ? { ...i, quantity: clampedQty, price: pricing.subtotal }
        : i,
    );
    setItems(updatedItems);
  };

  const handleCapColorChange = (designId: string, optionValue: string) => {
    const option = CART_CAP_OPTIONS.find((o) => o.value === optionValue);
    if (!option) return;
    const item = items.find((i) => i.design_id === designId);
    if (!item) return;
    const pricing = calculateOrderPrice({
      quantity: item.quantity,
      capColor: option.capColor,
      shrinkWrap: true,
      shippingMethod: "pickup",
      hasSetupFee: false,
      isCompanyStandardLabel: isCompanyLabelItem(item),
    });
    const updatedItems = items.map((i) =>
      i.design_id === designId
        ? {
            ...i,
            capColor: option.capColor,
            capColorHex: option.hex,
            price: pricing.subtotal,
          }
        : i,
    );
    setItems(updatedItems);
  };

  // Ensure Poly Shrink (required packaging) is always applied
  useEffect(() => {
    const needsUpdate = items.some((i) => !i.shrinkWrap);
    if (!needsUpdate) return;
    const nextItems = items.map((item) => {
      if (item.shrinkWrap) return item;
      const pricing = calculateOrderPrice({
        quantity: item.quantity,
        capColor: item.capColor || "white",
        shrinkWrap: true,
        shippingMethod: "pickup",
        hasSetupFee: false,
        isCompanyStandardLabel: isCompanyLabelItem(item),
      });
      return { ...item, shrinkWrap: true, price: pricing.subtotal };
    });
    setItems(nextItems);
  }, [items, setItems]);

  const handleItemSelect = (designId: string, isSelected: boolean) => {
    setSelectedItems((prev) => {
      const newSet = new Set(prev);
      if (isSelected) {
        newSet.add(designId);
      } else {
        newSet.delete(designId);
      }
      return newSet;
    });
  };

  const handleSelectAll = (selectAll: boolean) => {
    if (selectAll) {
      setSelectedItems(new Set(items.map((item) => item.design_id)));
    } else {
      setSelectedItems(new Set());
    }
  };

  const changeStandardPreview = (designId: string, direction: -1 | 1) => {
    setStandardPreviewIndex((prev) => {
      const current = prev[designId] ?? 0;
      const total = STANDARD_BOTTLE_IMAGES.length;
      const next = (current + direction + total) % total;
      return { ...prev, [designId]: next };
    });
  };

  const setStandardPreview = (designId: string, idx: number) => {
    setStandardPreviewIndex((prev) => ({ ...prev, [designId]: idx }));
  };

  const handleCheckout = () => {
    if (selectedItems.size === 0) {
      alert("Please select at least one item to proceed to checkout");
      return;
    }

    // Store only design_ids (not full items with images) to avoid quota exceeded error
    const selectedDesignIds = Array.from(selectedItems);
    sessionStorage.setItem(
      "selectedCartItemIds",
      JSON.stringify(selectedDesignIds),
    );
    router.push("/checkout");
  };

  const selectedItemsArray = items.filter((item) =>
    selectedItems.has(item.design_id),
  );
  const total = selectedItemsArray.reduce((sum, item) => sum + item.price, 0);
  const allSelected = items.length > 0 && selectedItems.size === items.length;
  const someSelected =
    selectedItems.size > 0 && selectedItems.size < items.length;
  const hasStandardLabelItems = items.some((item) => isCompanyLabelItem(item));
  const hasCustomLabelItems = items.some((item) => !isCompanyLabelItem(item));
  const showBackToHomeButton = hasStandardLabelItems;
  const showContinueDesignButton = hasCustomLabelItems;
  const handleGoBack = () => {
    router.push("/");
  };

  const [postCheckoutSuccess, setPostCheckoutSuccess] = useState(false);

  /** Stripe sometimes returns to the wrong path; finish payment only runs on /checkout. */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const pi = params.get("payment_intent");
    const rs = params.get("redirect_status");
    if (pi && rs === "succeeded") {
      const q = new URLSearchParams({
        payment_intent: pi,
        redirect_status: rs,
      });
      router.replace(`/checkout?${q.toString()}`);
    }
  }, [router]);

  useLayoutEffect(() => {
    if (typeof window === "undefined") return;
    if (sessionStorage.getItem("checkout_order_success") !== "1") return;
    void (async () => {
      try {
        await useCartStore.getState().clearCartPersisted();
      } catch (_) {}
      try {
        sessionStorage.removeItem("checkout_order_success");
      } catch (_) {}
      setPostCheckoutSuccess(true);
    })();
  }, []);

  return (
    <div
      className="min-h-screen p-2.5 sm:p-4 transition-colors"
      style={{ backgroundColor: "var(--background)" }}
    >
      <div className="max-w-6xl mx-auto">
        {!postCheckoutSuccess && (
        <div className="flex flex-row items-center justify-between gap-2 sm:gap-3 mb-3 sm:mb-6">
          <h1
            className="text-lg sm:text-2xl md:text-3xl font-bold transition-colors min-w-0 truncate"
            style={{ color: "var(--text-primary)" }}
          >
            Shopping Cart
          </h1>
          {(showBackToHomeButton || showContinueDesignButton) && (
            <div className="flex items-center gap-2 shrink-0">
              {showBackToHomeButton && (
                <button
                  type="button"
                  onClick={handleGoBack}
                  className="min-h-[38px] sm:min-h-[44px] px-3 sm:px-4 py-2 sm:py-2.5 border rounded-xl transition-colors text-xs sm:text-sm font-medium touch-manipulation"
                  style={{
                    backgroundColor: "var(--card-bg)",
                    borderColor: "var(--border-color)",
                    color: "var(--text-primary)",
                  }}
                  aria-label="Go back to home"
                  title="Go back to home"
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = "var(--hover-bg)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = "var(--card-bg)";
                  }}
                >
                  Back to Home
                </button>
              )}
              {showContinueDesignButton && (
                <button
                  onClick={() => {
                    if (typeof window !== "undefined")
                      sessionStorage.setItem("pendingTab", "label-design");
                    router.push("/design");
                  }}
                  className="min-h-[38px] sm:min-h-[44px] px-3 sm:px-4 py-2 sm:py-2.5 border rounded-xl transition-colors text-xs sm:text-sm font-medium touch-manipulation"
                  style={{
                    backgroundColor: "var(--card-bg)",
                    borderColor: "var(--border-color)",
                    color: "var(--text-primary)",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = "var(--hover-bg)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = "var(--card-bg)";
                  }}
                >
                  Continue Designing
                </button>
              )}
            </div>
          )}
        </div>
        )}

        {postCheckoutSuccess ? (
          <div
            className="border rounded-lg shadow-lg p-6 sm:p-10 text-center transition-colors"
            style={{
              backgroundColor: "var(--card-bg)",
              borderColor: "var(--border-color)",
            }}
          >
            <p
              className="text-lg sm:text-xl font-semibold mb-2"
              style={{ color: "#4DB64F" }}
            >
              Payment successful
            </p>
            <p
              className="mb-6 text-sm sm:text-base"
              style={{ color: "var(--text-muted)" }}
            >
              Your order was placed and your cart has been cleared.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center max-w-md mx-auto">
              <button
                type="button"
                onClick={() => router.push("/")}
                className="min-h-[44px] px-5 py-2.5 rounded-xl border font-medium text-sm touch-manipulation"
                style={{
                  borderColor: "var(--border-color)",
                  color: "var(--text-primary)",
                }}
              >
                Back to Home
              </button>
              <button
                type="button"
                onClick={() => router.push("/order")}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#4DB64F] text-white font-medium text-sm hover:bg-[#45a049] touch-manipulation"
              >
                My Orders
              </button>
            </div>
          </div>
        ) : items.length === 0 ? (
          <div
            className="border rounded-lg shadow-lg p-4 sm:p-8 text-center transition-colors"
            style={{
              backgroundColor: "var(--card-bg)",
              borderColor: "var(--border-color)",
            }}
          >
            <p
              className="mb-3 sm:mb-4 text-sm sm:text-lg transition-colors"
              style={{ color: "var(--text-secondary)" }}
            >
              Your cart is empty
            </p>
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 justify-center max-w-md mx-auto">
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== "undefined")
                    sessionStorage.setItem("pendingTab", "label-design");
                  router.push("/design");
                }}
                className="min-h-[38px] sm:min-h-[44px] flex-1 px-4 sm:px-5 py-2 sm:py-2.5 bg-[#4DB64F] text-white rounded-full hover:bg-[#45a049] transition-colors font-medium text-xs sm:text-base touch-manipulation"
              >
                Start Designing
              </button>
              <button
                type="button"
                onClick={handleGoBack}
                className="min-h-[38px] sm:min-h-[44px] flex-1 px-4 sm:px-5 py-2 sm:py-2.5 bg-[#4DB64F] text-white rounded-full hover:bg-[#45a049] transition-colors font-medium text-xs sm:text-base touch-manipulation"
              >
                Go Back
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-6">
            {/* Order Summary: first on mobile, right column on desktop */}
            <div className="lg:col-span-1 order-1 lg:order-2">
              <div
                className="border rounded-lg shadow-sm sm:shadow-lg p-3 sm:p-6 lg:sticky lg:top-4 transition-colors"
                style={{
                  backgroundColor: "var(--card-bg)",
                  borderColor: "var(--border-color)",
                }}
              >
                <h2
                  className="text-base sm:text-xl font-semibold mb-2 sm:mb-4 transition-colors"
                  style={{ color: "var(--text-primary)" }}
                >
                  Order Summary
                </h2>
                {selectedItems.size === 0 && (
                  <div
                    className="mb-3 sm:mb-4 p-2.5 sm:p-3 rounded-lg text-xs sm:text-sm transition-colors"
                    style={{
                      backgroundColor: "rgba(239, 68, 68, 0.1)",
                      color: "#ef4444",
                      border: "1px solid rgba(239, 68, 68, 0.3)",
                    }}
                  >
                    Please select items to proceed
                  </div>
                )}
                <div className="space-y-1.5 sm:space-y-3 mb-2 sm:mb-4 text-xs sm:text-base">
                  <div
                    className="flex justify-between transition-colors"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <span>
                      Subtotal ({selectedItems.size}{" "}
                      {selectedItems.size === 1 ? "item" : "items"})
                    </span>
                    <span
                      className="font-medium transition-colors"
                      style={{ color: "var(--text-primary)" }}
                    >
                      ${total.toFixed(2)}
                    </span>
                  </div>
                  <div
                    className="flex justify-between transition-colors"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <span>Shipping</span>
                    <span
                      className="font-medium transition-colors"
                      style={{ color: "var(--text-primary)" }}
                    >
                      Calculated at checkout
                    </span>
                  </div>
                  <div
                    className="border-t pt-2 sm:pt-3 flex justify-between text-base sm:text-lg font-semibold transition-colors"
                    style={{
                      borderColor: "var(--border-color)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <span>Total</span>
                    <span>${total.toFixed(2)}</span>
                  </div>
                </div>
                <button
                  onClick={handleCheckout}
                  disabled={selectedItems.size === 0}
                  className={`w-full min-h-[40px] sm:min-h-[48px] py-2.5 sm:py-3 rounded-lg font-semibold text-xs sm:text-base transition-colors touch-manipulation ${
                    selectedItems.size === 0
                      ? "bg-gray-400 cursor-not-allowed"
                      : "bg-[#4DB64F] text-white hover:bg-[#45a049]"
                  }`}
                >
                  {selectedItems.size === 0
                    ? "Select Items to Checkout"
                    : `Proceed to Checkout (${selectedItems.size} ${selectedItems.size === 1 ? "item" : "items"})`}
                </button>
              </div>
            </div>

            {/* Product list: second on mobile, left column on desktop */}
            <div className="lg:col-span-2 space-y-2 sm:space-y-4 order-2 lg:order-1">
              {/* Select All Checkbox */}
              <div
                className="border rounded-lg shadow-sm sm:shadow-lg p-2.5 sm:p-4 transition-colors mb-2 sm:mb-4"
                style={{
                  backgroundColor: "var(--card-bg)",
                  borderColor: "var(--border-color)",
                }}
              >
                <label className="flex items-center gap-2 cursor-pointer min-h-[36px] sm:min-h-[44px] touch-manipulation">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    ref={(input) => {
                      if (input) input.indeterminate = someSelected;
                    }}
                    onChange={(e) => handleSelectAll(e.target.checked)}
                    className="w-4 h-4 sm:w-5 sm:h-5 rounded border focus:ring-2 focus:ring-[#4DB64F] transition-colors cursor-pointer shrink-0"
                    style={{
                      backgroundColor: allSelected
                        ? "#4DB64F"
                        : "var(--input-bg)",
                      borderColor: allSelected
                        ? "#4DB64F"
                        : "var(--input-border)",
                    }}
                  />
                  <span
                    className="text-xs font-medium transition-colors"
                    style={{ color: "var(--text-primary)" }}
                  >
                    Select All ({selectedItems.size} of {items.length} selected)
                  </span>
                </label>
              </div>

              {items.map((item) => {
                const isSelected = selectedItems.has(item.design_id);
                const isCompanyLabel = isCompanyLabelItem(item);
                // Prioritize item.design (from storage) over designs array
                const design =
                  item.design || designs.find((d) => d._id === item.design_id);

                const standardImageIdx = standardPreviewIndex[item.design_id] ?? 0;
                const previewImage = isCompanyLabel
                  ? STANDARD_BOTTLE_IMAGES[standardImageIdx]
                  : design?.bottle_snapshot || design?.label_image;

                const minQty = getMinQuantityForItem(item);
                const caseCount = Math.ceil(item.quantity / BOTTLES_PER_CASE);
                const hex =
                  item.capColorHex ??
                  (item.design?.design_json?.capColor
                    ? String(item.design.design_json.capColor).startsWith("#")
                      ? item.design.design_json.capColor
                      : `#${item.design.design_json.capColor}`
                    : undefined);
                const swatchColor =
                  hex || getCapColorSwatch(item.capColor || "white");
                const capLabel = getCapColorDisplayLabel(
                  hex,
                  item.capColor || "white",
                );
                const isBase = isBaseCapColor(hex, item.capColor || "white");
                const changeOptions = [
                  { value: "custom", label: "Custom (current)" },
                  ...CART_CAP_OPTIONS,
                ];

                return (
                  <div
                    key={item.design_id}
                    className={`border rounded-xl sm:rounded-lg shadow-sm sm:shadow-lg overflow-hidden transition-colors ${
                      isSelected ? "ring-2" : ""
                    }`}
                    style={{
                      backgroundColor: "var(--card-bg)",
                      borderColor: isSelected
                        ? "#4DB64F"
                        : "var(--border-color)",
                    }}
                  >
                    <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:gap-4 sm:p-6">
                      {/* Mobile: image on top; desktop: image left */}
                      <div className="w-full sm:w-64 sm:shrink-0 flex flex-col">
                        <div
                          className="aspect-4/3 sm:aspect-square w-full sm:w-64 sm:h-64 rounded-t-xl sm:rounded-lg overflow-hidden border-b sm:border-b-0 transition-colors relative"
                          style={{
                            backgroundColor: "var(--input-bg)",
                            borderColor: "var(--border-color)",
                          }}
                        >
                          {isCompanyLabel ? (
                            <div className="w-full h-full overflow-hidden">
                              <div
                                className="flex h-full transition-transform duration-500 ease-in-out"
                                style={{
                                  width: `${STANDARD_BOTTLE_IMAGES.length * 100}%`,
                                  transform: `translateX(-${standardImageIdx * (100 / STANDARD_BOTTLE_IMAGES.length)}%)`,
                                }}
                              >
                                {STANDARD_BOTTLE_IMAGES.map((imgSrc) => (
                                  <div
                                    key={`${item.design_id}-${imgSrc}`}
                                    className="h-full shrink-0 flex items-center justify-center"
                                    style={{
                                      width: `${100 / STANDARD_BOTTLE_IMAGES.length}%`,
                                    }}
                                  >
                                    <img
                                      src={imgSrc}
                                      alt="Standard bottle preview"
                                      className="w-full h-full object-cover transition-all duration-500 ease-in-out"
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          ) : previewImage ? (
                            <img
                              src={previewImage}
                              alt="Design preview"
                              className="w-full h-full object-contain transition-all duration-500 ease-in-out"
                              onError={(e) => {
                                const target = e.target as HTMLImageElement;
                                target.style.display = "none";
                                const parent = target.parentElement;
                                if (parent) {
                                  const fallback =
                                    document.createElement("div");
                                  fallback.className =
                                    "w-full h-full flex items-center justify-center text-xs sm:text-sm";
                                  fallback.style.color = "var(--text-muted)";
                                  fallback.textContent = "Preview";
                                  parent.appendChild(fallback);
                                }
                              }}
                            />
                          ) : (
                            <span
                              className="text-xs sm:text-sm"
                              style={{ color: "var(--text-muted)" }}
                            >
                              Preview
                            </span>
                          )}
                        </div>
                        {isCompanyLabel && (
                          <div
                            className="mt-3 p-2 rounded-lg border flex items-center gap-2"
                            style={{
                              backgroundColor: "var(--card-bg)",
                              borderColor: "var(--border-color)",
                            }}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                changeStandardPreview(item.design_id, -1)
                              }
                              className="w-8 h-8 rounded-full border text-sm font-bold flex items-center justify-center transition-colors"
                              style={{
                                backgroundColor: "var(--card-bg)",
                                borderColor: "var(--border-color)",
                                color: "var(--text-primary)",
                              }}
                              aria-label="Previous image"
                            >
                              {"<"}
                            </button>
                            <div className="flex-1 flex items-center justify-center gap-1.5">
                              {STANDARD_BOTTLE_IMAGES.map((imgSrc, idx) => (
                                <button
                                  key={`${item.design_id}-thumb-${idx}`}
                                  type="button"
                                  onClick={() =>
                                    setStandardPreview(item.design_id, idx)
                                  }
                                  className="w-9 h-9 rounded-md overflow-hidden border transition-all"
                                  style={{
                                    borderColor:
                                      idx === standardImageIdx
                                        ? "#4DB64F"
                                        : "var(--border-color)",
                                    boxShadow:
                                      idx === standardImageIdx
                                        ? "0 0 0 1px #4DB64F inset"
                                        : "none",
                                  }}
                                  aria-label={`Show standard image ${idx + 1}`}
                                >
                                  <img
                                    src={imgSrc}
                                    alt={`Standard preview ${idx + 1}`}
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                              ))}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                changeStandardPreview(item.design_id, 1)
                              }
                              className="w-8 h-8 rounded-full border text-sm font-bold flex items-center justify-center transition-colors"
                              style={{
                                backgroundColor: "var(--card-bg)",
                                borderColor: "var(--border-color)",
                                color: "var(--text-primary)",
                              }}
                              aria-label="Next image"
                            >
                              {">"}
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0 p-3 sm:p-0">
                        <h3
                          className="text-sm sm:text-lg font-semibold mb-2 transition-colors text-center sm:text-left"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {isCompanyLabel
                            ? "500ml Bottle — Emerald Water label"
                            : "500ml Custom Labeled Bottle"}
                        </h3>
                        {isCompanyLabel && (
                          <p
                            className="text-[11px] sm:text-xs mb-2 -mt-1"
                            style={{ color: "var(--text-muted)" }}
                          >
                            Standard company label (no custom artwork).
                          </p>
                        )}

                        <div className="flex items-center justify-between gap-2 mb-1 sm:mb-3">
                          <label
                            className="text-xs sm:text-sm font-medium shrink-0"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            Qty (min {minQty.toLocaleString()})
                          </label>
                          <input
                            type="number"
                            min={minQty}
                            step="30"
                            value={item.quantity}
                            onChange={(e) =>
                              handleQuantityChange(
                                item.design_id,
                                parseInt(e.target.value, 10) || minQty,
                              )
                            }
                            className="w-20 sm:w-32 px-2 py-1.5 text-xs sm:text-sm border rounded-lg focus:outline-none focus:border-[#4DB64F] touch-manipulation text-right"
                            style={{
                              backgroundColor: "var(--input-bg)",
                              borderColor: "var(--input-border)",
                              color: "var(--text-primary)",
                            }}
                          />
                        </div>
                        <p
                          className="text-[11px] sm:text-xs mb-2 sm:mb-3 -mt-0.5"
                          style={{ color: "var(--text-muted)" }}
                        >
                          Packaged in cases of {BOTTLES_PER_CASE} • Box
                          required: {caseCount}{" "}
                          {caseCount === 1 ? "case" : "cases"}
                        </p>

                        {!isCompanyLabel && (
                          <div className="mb-3 flex items-center justify-between gap-2 flex-wrap">
                            <span
                              className="text-xs sm:text-sm font-medium shrink-0"
                              style={{ color: "var(--text-secondary)" }}
                            >
                              Cap colour
                            </span>
                            <div
                              className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs sm:text-sm shrink-0"
                              style={{
                                backgroundColor: "var(--input-bg)",
                                borderColor: "var(--border-color)",
                                color: "var(--text-primary)",
                              }}
                            >
                              <span
                                className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full border shrink-0"
                                style={{
                                  backgroundColor: swatchColor,
                                  borderColor:
                                    !hex &&
                                    (item.capColor || "white") === "white"
                                      ? "var(--border-color)"
                                      : "transparent",
                                }}
                                aria-hidden
                              />
                              {capLabel}
                            </div>
                            {!isBase && (
                              <>
                                <p
                                  className="text-[11px] sm:text-xs mt-1.5 px-2 py-1.5 rounded-lg font-medium border"
                                  style={{
                                    color: "#166534",
                                    backgroundColor: "rgba(34, 197, 94, 0.2)",
                                    borderColor: "rgba(34, 197, 94, 0.5)",
                                  }}
                                >
                                  Other cap colors available on orders over
                                  3,000 quantity.
                                </p>
                                <div className="mt-1.5 sm:mt-2">
                                  <span
                                    className="text-[11px] sm:text-xs font-medium block mb-0.5"
                                    style={{ color: "var(--text-secondary)" }}
                                  >
                                    Change to standard colour
                                  </span>
                                  <ThemeSelect
                                    value="custom"
                                    onChange={(value) =>
                                      value !== "custom" &&
                                      handleCapColorChange(
                                        item.design_id,
                                        value,
                                      )
                                    }
                                    options={changeOptions.map((o) => ({
                                      value: o.value,
                                      label: o.label,
                                    }))}
                                    className="max-w-xs"
                                  />
                                </div>
                              </>
                            )}
                          </div>
                        )}

                        <div
                          className="flex items-center justify-between pt-2 border-t"
                          style={{ borderColor: "var(--border-color)" }}
                        >
                          <span
                            className="text-sm sm:text-lg font-semibold transition-colors"
                            style={{ color: "var(--text-primary)" }}
                          >
                            ${item.price.toFixed(2)}
                          </span>
                          <div className="flex items-center gap-3">
                            <button
                              onClick={() => removeFromCart(item.design_id)}
                              className="text-red-500 hover:text-red-400 text-xs font-medium py-1 touch-manipulation"
                            >
                              Remove
                            </button>
                            <input
                              type="checkbox"
                              aria-label="Select item"
                              checked={isSelected}
                              onChange={(e) =>
                                handleItemSelect(item.design_id, e.target.checked)
                              }
                              className="w-4 h-4 sm:w-5 sm:h-5 rounded border focus:ring-2 focus:ring-[#4DB64F] cursor-pointer touch-manipulation shrink-0"
                              style={{
                                backgroundColor: isSelected
                                  ? "#4DB64F"
                                  : "var(--input-bg)",
                                borderColor: isSelected
                                  ? "#4DB64F"
                                  : "var(--input-border)",
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
