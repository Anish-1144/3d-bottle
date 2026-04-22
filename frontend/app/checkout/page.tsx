"use client";

import {
  Suspense,
  useEffect,
  useState,
  useRef,
  useCallback,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { loadStripe } from "@stripe/stripe-js";
import { Elements } from "@stripe/react-stripe-js";
import { useCartStore } from "@/lib/store";
import {
  shippingAPI,
  paymentAPI,
  designAPI,
  couponAPI,
  pricingAPI,
  checkoutAPI,
} from "@/lib/api";
import { indexedDBManager } from "@/lib/indexedDB";
import {
  calculateOrderPrice,
  isCompanyStandardLabelOrder,
  SETUP_FEE,
  SHIPPING_OPTIONS,
  isReginaPostalCode,
  type ShippingMethod,
} from "@/lib/pricing";
import CheckoutPaymentForm from "@/components/CheckoutPaymentForm";
import UniversalLoader from "@/components/UniversalLoader";

const CHECKOUT_PENDING_KEY = "checkout_pending_payment";
/** UI-only: first visit to checkout this session starts a 24h countdown (not enforced server-side). */
const ORDER_SUMMARY_24H_TIMER_KEY = "checkout_order_summary_24h_start_ms";
const TWENTY_FOUR_H_MS = 24 * 60 * 60 * 1000;

function formatCountdownHMS(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

type FinalizeSuccessPayload = {
  paymentIntentId: string;
  orders: Array<{ _id?: string; order_id?: string; [key: string]: unknown }>;
  alreadyCompleted?: boolean;
};

function persistOrderAccessTokenFromFinalize(fin: { orderAccessToken?: string }) {
  if (typeof window === "undefined") return;
  const t = fin.orderAccessToken;
  if (t && typeof t === "string") {
    try {
      localStorage.setItem("orderToken", t);
    } catch (_) {}
  }
}

/** design_id on Order may be an ObjectId string or a populated subdocument. */
function designIdsFromFinalizeOrders(
  orders: FinalizeSuccessPayload["orders"] | undefined,
): string[] {
  const out: string[] = [];
  for (const o of orders || []) {
    if (!o || typeof o !== "object") continue;
    const raw = (o as Record<string, unknown>).design_id;
    let id: string | undefined;
    if (raw != null && typeof raw === "object" && "_id" in (raw as object)) {
      id = String((raw as { _id: unknown })._id);
    } else if (raw != null) {
      id = String(raw);
    }
    if (id && !id.startsWith("local-")) out.push(id);
  }
  return out;
}

type CheckoutPendingPayment = {
  formData: {
    company_name: string;
    full_name: string;
    email: string;
    phone: string;
    address: string;
    address2: string;
    cityName: string;
    stateName: string;
    countryName: string;
    postalCode: string;
    cityId: number;
    stateId: number;
    countryId: number;
  };
  paymentIntentId: string;
  shippingMethod: ShippingMethod;
  selectedCarrier: any;
  items: Array<{
    design_id: string;
    quantity: number;
    price: number;
    orderType?: string;
    design?: { design_json?: { isCompanyStandard?: boolean } };
  }>;
  appliedCoupon: {
    code: string;
    discount_amount: number;
    discount_type?: string;
  } | null;
  notes?: string;
  /** Snapshot at pay time — custom-label setup fee only applies when true */
  isFirstOrder?: boolean;
  /** Nominal setup fee ($) included in checkout math at pay time (0 if N/A). */
  checkoutSetupFeeNominal?: number;
  /** Admin global setup-fee waiver at pay time (for redirect fallback). */
  setupFeeWaived?: boolean;
};

function CheckoutContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    items: allCartItems,
    orderNotes,
    setOrderNotes,
    setItems: setCartItems,
  } = useCartStore();
  const [items, setItems] = useState<any[]>([]);
  const [formData, setFormData] = useState({
    company_name: "",
    full_name: "",
    email: "",
    phone: "",
    address: "",
    address2: "",
    cityName: "",
    stateName: "",
    countryName: "",
    postalCode: "",
    cityId: 0,
    stateId: 0,
    countryId: 0,
  });
  const [shippingMethod, setShippingMethod] =
    useState<ShippingMethod>("shipping");
  const [localDeliveryPostalInput, setLocalDeliveryPostalInput] = useState("");
  const [localDeliveryEligible, setLocalDeliveryEligible] = useState<
    boolean | null
  >(null);
  const [loading, setLoading] = useState(false);
  /** Full-screen overlay while POST /checkout/finalize runs (after Stripe success). */
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const [error, setError] = useState("");

  // Address autocomplete
  const [addressSuggestions, setAddressSuggestions] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [addressSearchQuery, setAddressSearchQuery] = useState("");
  const [noAddressesFound, setNoAddressesFound] = useState(false);
  const [loadingAddresses, setLoadingAddresses] = useState(false);
  const addressInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastSearchQueryRef = useRef<string>("");
  const pendingFormDataRef = useRef<typeof formData | null>(null);

  // Carrier rates
  const [carrierRates, setCarrierRates] = useState<any[]>([]);
  const [selectedCarrier, setSelectedCarrier] = useState<any | null>(null);
  const [loadingRates, setLoadingRates] = useState(false);
  const [ratesError, setRatesError] = useState("");

  // Stripe payment
  const [paymentClientSecret, setPaymentClientSecret] = useState<string | null>(
    null,
  );
  const [paymentIntentId, setPaymentIntentId] = useState<string | null>(null);
  const [stripePromise] = useState(() => {
    const key = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
    return key ? loadStripe(key) : null;
  });

  // Order success popup (replaces alert)
  const [showOrderSuccessModal, setShowOrderSuccessModal] = useState(false);
  /** Confirmed server response from POST /checkout/finalize (orders created in DB). */
  const [checkoutSuccessDetails, setCheckoutSuccessDetails] =
    useState<FinalizeSuccessPayload | null>(null);
  const [successNavLoading, setSuccessNavLoading] = useState<
    null | "home" | "orders"
  >(null);
  /** Set true right before clearCartPersisted on successful payment — prevents empty-cart effects from redirecting to /cart and hiding the modal. */
  const checkoutSucceededRef = useRef(false);

  // Coupon
  const [couponCodeInput, setCouponCodeInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discount_amount: number;
    message?: string;
    discount_type?: string;
  } | null>(null);
  const [couponError, setCouponError] = useState("");
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [isFirstOrder, setIsFirstOrder] = useState(true);
  const [designApprovalConfirmed, setDesignApprovalConfirmed] = useState(false);

  const [boxConfig, setBoxConfig] = useState({
    boxLength: 40,
    boxWidth: 25,
    boxHeight: 20,
    weightPerCase: 15,
    bottlesPerCase: 30,
  });
  const [pricingSetupFee, setPricingSetupFee] = useState(SETUP_FEE);
  /** Admin toggle: when true, setup fee is waived (charged $0; UI shows struck list price). */
  const [setupFeeWaived, setSetupFeeWaived] = useState(false);
  /** UI-only attention timer in order summary (24h from first checkout view this session). */
  const [orderSummaryTimerDisplay, setOrderSummaryTimerDisplay] =
    useState("24:00:00");

  const hasCustomLabelItems = items.some(
    (item) =>
      item.orderType !== "company_label" &&
      item?.design?.design_json?.isCompanyStandard !== true,
  );

  useEffect(() => {
    pricingAPI
      .getConfig()
      .then((res: any) => {
        if (res?.success && res.config) {
          const cfg = res.config;
          setBoxConfig({
            boxLength: cfg.boxLength ?? 40,
            boxWidth: cfg.boxWidth ?? 25,
            boxHeight: cfg.boxHeight ?? 20,
            weightPerCase: cfg.weightPerCase ?? 15,
            bottlesPerCase: cfg.bottlesPerCase ?? 30,
          });
          const sf = Number(cfg.setupFee);
          setPricingSetupFee(Number.isFinite(sf) && sf >= 0 ? sf : SETUP_FEE);
          setSetupFeeWaived(cfg.isWaived === true);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let startMs = Number(sessionStorage.getItem(ORDER_SUMMARY_24H_TIMER_KEY));
    if (!Number.isFinite(startMs) || startMs <= 0) {
      startMs = Date.now();
      sessionStorage.setItem(ORDER_SUMMARY_24H_TIMER_KEY, String(startMs));
    }
    const tick = () => {
      const elapsed = Date.now() - startMs;
      const leftMs = Math.max(0, TWENTY_FOUR_H_MS - elapsed);
      const totalSec = Math.floor(leftMs / 1000);
      setOrderSummaryTimerDisplay(formatCountdownHMS(totalSec));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    // After payment, do not re-sync from Zustand — a late hydration or stale save could repopulate the cart.
    if (showOrderSuccessModal || checkoutSucceededRef.current) {
      return;
    }

    const withCurrentLinePrices = (
      cartItems: typeof allCartItems,
    ): typeof allCartItems =>
      cartItems.map((item) => {
        const pricing = calculateOrderPrice({
          quantity: item.quantity,
          capColor: item.capColor || "white",
          shrinkWrap: item.shrinkWrap !== false,
          shippingMethod: "pickup",
          hasSetupFee: false,
          isCompanyStandardLabel: isCompanyStandardLabelOrder(item),
        });
        return { ...item, price: pricing.subtotal };
      });

    // Get selected design_ids from sessionStorage (set by cart page)
    const selectedIdsStr =
      typeof window !== "undefined"
        ? sessionStorage.getItem("selectedCartItemIds")
        : null;
    if (selectedIdsStr) {
      try {
        const selectedDesignIds = JSON.parse(selectedIdsStr);
        if (
          selectedDesignIds &&
          Array.isArray(selectedDesignIds) &&
          selectedDesignIds.length > 0
        ) {
          // Filter cart items by selected design_ids
          const selectedItems = allCartItems.filter((item) =>
            selectedDesignIds.includes(item.design_id),
          );

          if (selectedItems.length > 0) {
            const priced = withCurrentLinePrices(selectedItems);
            setItems(priced);
            const prevCart = useCartStore.getState().items;
            const merged = prevCart.map((ci) => {
              const row = priced.find((x) => x.design_id === ci.design_id);
              return row ? { ...ci, price: row.price } : ci;
            });
            if (merged.some((n, i) => n.price !== prevCart[i]?.price)) {
              setCartItems(merged);
            }
            // Clear sessionStorage after reading
            sessionStorage.removeItem("selectedCartItemIds");
            return;
          }
        }
      } catch (error) {
        console.error("Error parsing selected item IDs:", error);
      }
    }

    // Fallback to all cart items if no selected items (backward compatibility)
    if (allCartItems.length > 0) {
      const priced = withCurrentLinePrices(allCartItems);
      setItems(priced);
      if (priced.some((n, i) => n.price !== allCartItems[i]?.price)) {
        setCartItems(priced);
      }
    } else if (!showOrderSuccessModal && !checkoutSucceededRef.current) {
      router.push("/cart");
    }
  }, [router, allCartItems, showOrderSuccessModal]);

  useEffect(() => {
    if (
      items.length === 0 &&
      !showOrderSuccessModal &&
      !checkoutSucceededRef.current
    ) {
      const timer = setTimeout(() => {
        router.push("/cart");
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [items.length, router, showOrderSuccessModal]);

  // Check if customer has placed orders before (for first-order coupons)
  useEffect(() => {
    const email = formData.email?.trim().toLowerCase();
    if (!email || email.length < 3) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await couponAPI.checkFirstOrder(email);
        if (!cancelled && typeof res?.is_first_order === "boolean") {
          setIsFirstOrder(res.is_first_order);
        }
      } catch {
        if (!cancelled) setIsFirstOrder(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [formData.email]);

  // Handle return from Stripe redirect (e.g. 3D Secure) — create orders when payment succeeded
  const handlingRedirectRef = useRef(false);
  useEffect(() => {
    if (typeof window === "undefined" || handlingRedirectRef.current) return;
    const redirectStatus = searchParams.get("redirect_status");
    const paymentIntentIdFromUrl = searchParams.get("payment_intent");
    if (redirectStatus !== "succeeded" || !paymentIntentIdFromUrl) return;

    const raw = sessionStorage.getItem(CHECKOUT_PENDING_KEY);

    handlingRedirectRef.current = true;
    (async () => {
      try {
        if (raw) {
          let pending: CheckoutPendingPayment;
          try {
            pending = JSON.parse(raw);
          } catch {
            handlingRedirectRef.current = false;
            return;
          }
          if (pending.paymentIntentId !== paymentIntentIdFromUrl) {
            handlingRedirectRef.current = false;
            return;
          }
          await completeOrderAfterPayment(paymentIntentIdFromUrl, pending);
        } else {
          setIsPlacingOrder(true);
          setLoading(true);
          // Session storage lost (new tab / privacy) — server still has PendingCheckout by paymentIntentId
          const fin = (await checkoutAPI.finalize(
            paymentIntentIdFromUrl,
          )) as {
            success?: boolean;
            orders?: FinalizeSuccessPayload["orders"];
            alreadyCompleted?: boolean;
            message?: string;
            orderAccessToken?: string;
          };
          if (!fin?.success) {
            throw new Error(
              fin?.message || "Could not complete order from saved checkout.",
            );
          }
          persistOrderAccessTokenFromFinalize(fin);
          setCheckoutSuccessDetails({
            paymentIntentId: paymentIntentIdFromUrl,
            orders: fin.orders || [],
            alreadyCompleted: !!fin.alreadyCompleted,
          });
          checkoutSucceededRef.current = true;
          const paidFromOrders = designIdsFromFinalizeOrders(fin.orders);
          if (paidFromOrders.length > 0) {
            await useCartStore
              .getState()
              .removeCartItemsByDesignIdsPersisted(paidFromOrders);
          } else {
            await useCartStore.getState().clearCartPersisted();
          }
          try {
            if (useCartStore.getState().items.length === 0) {
              sessionStorage.setItem("checkout_order_success", "1");
            }
          } catch (_) {}
          setItems([]);
          setShowOrderSuccessModal(true);
        }
        sessionStorage.removeItem(CHECKOUT_PENDING_KEY);
        window.history.replaceState({}, "", window.location.pathname);
      } catch (e) {
        setError(
          (e as Error).message ||
            "Failed to complete order after payment. Your payment may have succeeded — contact support with your receipt.",
        );
      } finally {
        setLoading(false);
        setIsPlacingOrder(false);
        handlingRedirectRef.current = false;
      }
    })();
  }, [searchParams]);

  // Address autocomplete handler with request cancellation
  const handleAddressSearch = useCallback(async (query: string) => {
    // Trim and normalize query
    const normalizedQuery = query.trim();

    // Minimum 3 characters required
    if (normalizedQuery.length < 3) {
      setAddressSuggestions([]);
      setShowSuggestions(false);
      setNoAddressesFound(false);
      setLoadingAddresses(false);
      lastSearchQueryRef.current = "";
      return;
    }

    // Skip if query hasn't changed (prevent duplicate calls)
    if (normalizedQuery === lastSearchQueryRef.current) {
      return;
    }

    // Cancel previous request if still pending
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    // Create new abort controller for this request
    const abortController = new AbortController();
    abortControllerRef.current = abortController;
    lastSearchQueryRef.current = normalizedQuery;

    setLoadingAddresses(true);
    setNoAddressesFound(false);

    try {
      // Pass city, state, country, and postalCode if available for automatic fallback
      const response = await shippingAPI.addressAutocomplete(
        normalizedQuery,
        abortController.signal,
        formData.cityName,
        formData.stateName,
        formData.countryName,
        formData.postalCode,
      );

      // Check if request was aborted
      if (abortController.signal.aborted) {
        return;
      }

      if (response.Success) {
        // Handle both cases: addresses found or empty array (fallback may have been used)
        const addresses = Array.isArray(response.Data) ? response.Data : [];
        if (addresses.length > 0) {
          setAddressSuggestions(addresses);
          setShowSuggestions(true);
          setNoAddressesFound(false);

          // If fallback was used and we got a synthetic address, update formData with IDs
          if (response.Message && response.Message.includes("fallback")) {
            const address = addresses[0];
            if (address.CityId && address.StateId && address.CountryId) {
              setFormData((prev) => ({
                ...prev,
                cityId: address.CityId,
                stateId: address.StateId,
                countryId: address.CountryId,
                cityName: address.CityName || prev.cityName,
                stateName: address.StateName || prev.stateName,
                countryName: address.CountryName || prev.countryName,
                address: address.Address || prev.address,
                postalCode: address.PostalCode || prev.postalCode,
              }));
              console.log(
                "[AddressAutocomplete] ✅ Updated formData with IDs from fallback",
              );
            }
          }
        } else {
          // No addresses found even after fallback attempt
          setAddressSuggestions([]);
          setShowSuggestions(false);
          setNoAddressesFound(true);
          console.log(
            "[AddressAutocomplete] No addresses found:",
            response.Message || "No addresses matching your search",
          );
        }
      } else {
        setAddressSuggestions([]);
        setShowSuggestions(false);
        setNoAddressesFound(false);
      }
    } catch (error: any) {
      // Ignore abort errors - these are expected when user types quickly
      if (error.name === "AbortError" || abortController.signal.aborted) {
        return;
      }
      // Only log and handle real errors
      console.error("Address autocomplete error:", error);
      setAddressSuggestions([]);
      setShowSuggestions(false);
      setNoAddressesFound(false);
    } finally {
      // Always reset loading state unless request was aborted
      if (!abortController.signal.aborted) {
        setLoadingAddresses(false);
      }
    }
  }, []);

  // Optimized debounced address search with throttling
  // Increased delay to 600ms to reduce API calls
  const debouncedAddressSearch = useRef<NodeJS.Timeout | null>(null);
  useEffect(() => {
    // Clear previous timeout
    if (debouncedAddressSearch.current) {
      clearTimeout(debouncedAddressSearch.current);
    }

    // Only search if query is meaningful (3+ characters)
    if (addressSearchQuery.trim().length < 3) {
      setAddressSuggestions([]);
      setShowSuggestions(false);
      setNoAddressesFound(false);
      setLoadingAddresses(false);
      return;
    }

    // Debounce API call - wait 600ms after user stops typing
    debouncedAddressSearch.current = setTimeout(() => {
      handleAddressSearch(addressSearchQuery);
    }, 600);

    return () => {
      if (debouncedAddressSearch.current) {
        clearTimeout(debouncedAddressSearch.current);
      }
    };
  }, [addressSearchQuery, handleAddressSearch]);

  // Handle address selection from autocomplete
  const handleAddressSelect = (suggestion: any) => {
    setFormData({
      ...formData,
      address: suggestion.Address,
      cityName: suggestion.CityName,
      stateName: suggestion.StateName,
      countryName: suggestion.CountryName,
      postalCode: suggestion.PostalCode,
      cityId: suggestion.CityId,
      stateId: suggestion.StateId,
      countryId: suggestion.CountryId,
    });
    setAddressSearchQuery(suggestion.Address);
    setShowSuggestions(false);
    setAddressSuggestions([]);
    setNoAddressesFound(false);
    setLoadingAddresses(false);
    // Cancel any pending requests
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      if (debouncedAddressSearch.current) {
        clearTimeout(debouncedAddressSearch.current);
      }
    };
  }, []);

  // Fetch carrier rates when address is complete
  const fetchCarrierRates = useCallback(async () => {
    // After successful payment the cart is cleared — do not call SmartT with Quantity/Weight 0
    if (!items.length) {
      setCarrierRates([]);
      setSelectedCarrier(null);
      setLoadingRates(false);
      return;
    }

    // Check if we have all required address fields
    if (
      !formData.cityName ||
      !formData.stateName ||
      !formData.countryName ||
      !formData.postalCode
    ) {
      setCarrierRates([]);
      setSelectedCarrier(null);
      return;
    }

    // If we don't have location IDs, try to get them using fallback system
    let cityId = formData.cityId;
    let stateId = formData.stateId;
    let countryId = formData.countryId;

    if (!cityId || !stateId || !countryId) {
      console.log("[Checkout] Missing location IDs, using fallback system...");
      setLoadingRates(true);
      setRatesError("");

      try {
        const locationResult = await shippingAPI.getLocationIds({
          city: formData.cityName,
          state: formData.stateName,
          country: formData.countryName,
          address: formData.address,
          postalCode: formData.postalCode,
        });

        if (locationResult.Success) {
          cityId = locationResult.CityId;
          stateId = locationResult.StateId;
          countryId = locationResult.CountryId;

          // Update formData with the IDs we found
          setFormData((prev) => ({
            ...prev,
            cityId,
            stateId,
            countryId,
          }));

          console.log("[Checkout] ✅ Got location IDs from fallback:", {
            CityId: cityId,
            StateId: stateId,
            CountryId: countryId,
            Source: locationResult.Source,
          });
        } else {
          console.error(
            "[Checkout] ❌ Failed to get location IDs:",
            locationResult.ErrorMessage,
          );
          setRatesError(
            "Could not validate address. Please check your address details.",
          );
          setLoadingRates(false);
          return;
        }
      } catch (error: any) {
        console.error("[Checkout] Error getting location IDs:", error);
        setRatesError("Failed to validate address. Please try again.");
        setLoadingRates(false);
        return;
      }
    }

    // If we still don't have all IDs, can't proceed
    if (!cityId || !stateId || !countryId) {
      setRatesError(
        "Could not find address details. Please check your address.",
      );
      setLoadingRates(false);
      return;
    }

    if (shippingMethod !== "shipping") {
      setCarrierRates([]);
      setSelectedCarrier(null);
      return;
    }

    const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
    if (totalQuantity < 1) {
      setCarrierRates([]);
      setSelectedCarrier(null);
      setLoadingRates(false);
      return;
    }

    setLoadingRates(true);
    setRatesError("");

    try {
      const cases = Math.ceil(totalQuantity / boxConfig.bottlesPerCase);
      const totalWeight = Math.ceil(cases * boxConfig.weightPerCase);

      const rateRequest = {
        ShipmentCustomers: [
          {
            CustomerId: 0,
            Name: formData.full_name || formData.company_name,
            Address: formData.address,
            CityId: cityId,
            StateId: stateId,
            countryId: countryId,
            PostalCode: formData.postalCode,
            Email: formData.email,
            Phone: formData.phone.replace(/\D/g, "").slice(0, 10),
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
      };

      const response = await shippingAPI.getCarrierRates(rateRequest);
      console.log("[Checkout] Carrier rates response:", response);

      if (response.Success && response.Response) {
        const filtered = (response.Response || []).filter(
          (r: any) => !(r.ServiceName || "").toLowerCase().includes("library"),
        );
        console.log(
          "[Checkout] Setting carrier rates:",
          filtered.length,
          "options",
        );
        setCarrierRates(filtered);
        setRatesError("");
        setSelectedCarrier((prev: any) => {
          if (!prev) return null;
          const match = filtered.find(
            (r: any) => r.CarrierId === prev.CarrierId,
          );
          return match ?? null;
        });
      } else {
        console.error(
          "[Checkout] Failed to get carrier rates:",
          response.ErrorMessage,
        );
        setCarrierRates([]);
        setSelectedCarrier(null);
        setRatesError(response.ErrorMessage || "Failed to fetch carrier rates");
      }
    } catch (error: any) {
      console.error("Get carrier rates error:", error);
      setCarrierRates([]);
      setSelectedCarrier(null);
      setRatesError(error.message || "Failed to fetch carrier rates");
    } finally {
      setLoadingRates(false);
    }
  }, [formData, items, shippingMethod, boxConfig]);

  // Automatically fetch location IDs when city, state, country names are filled
  useEffect(() => {
    const fetchLocationIds = async () => {
      // Only fetch if we have all three name fields but don't have all IDs yet
      if (
        formData.cityName &&
        formData.stateName &&
        formData.countryName &&
        (!formData.cityId || !formData.stateId || !formData.countryId)
      ) {
        console.log("[Checkout] Auto-fetching location IDs for:", {
          city: formData.cityName,
          state: formData.stateName,
          country: formData.countryName,
        });

        try {
          const locationResult = await shippingAPI.getLocationIds({
            city: formData.cityName,
            state: formData.stateName,
            country: formData.countryName,
            address: formData.address,
            postalCode: formData.postalCode,
          });

          if (locationResult.Success) {
            console.log("[Checkout] ✅ Auto-fetched location IDs:", {
              CityId: locationResult.CityId,
              StateId: locationResult.StateId,
              CountryId: locationResult.CountryId,
              Source: locationResult.Source,
            });

            // Update formData with the IDs
            setFormData((prev) => ({
              ...prev,
              cityId: locationResult.CityId,
              stateId: locationResult.StateId,
              countryId: locationResult.CountryId,
            }));
          } else {
            console.warn(
              "[Checkout] ⚠️ Could not auto-fetch location IDs:",
              locationResult.ErrorMessage,
            );
          }
        } catch (error: any) {
          console.error("[Checkout] Error auto-fetching location IDs:", error);
        }
      }
    };

    // Debounce the API call to avoid too many requests (wait 800ms after user stops typing)
    const timer = setTimeout(() => {
      fetchLocationIds();
    }, 800);

    return () => clearTimeout(timer);
  }, [
    formData.cityName,
    formData.stateName,
    formData.countryName,
    formData.address,
    formData.postalCode,
  ]);

  // Fetch rates when address is complete and shipping method is 'shipping'
  useEffect(() => {
    if (
      shippingMethod === "shipping" &&
      formData.cityId &&
      formData.stateId &&
      formData.countryId &&
      items.length > 0
    ) {
      fetchCarrierRates();
    } else {
      setCarrierRates([]);
      setSelectedCarrier(null);
    }
  }, [
    shippingMethod,
    formData.cityId,
    formData.stateId,
    formData.countryId,
    fetchCarrierRates,
    items,
  ]);

  const handleApplyCoupon = async () => {
    const code = couponCodeInput.trim().toUpperCase();
    if (!code) {
      setCouponError("Enter a coupon code.");
      return;
    }
    setCouponError("");
    setApplyingCoupon(true);
    try {
      const subtotalForValidation = items.reduce((sum, i) => sum + i.price, 0);
      const setupFeeForValidation =
        isFirstOrder && hasCustomLabelItems
          ? setupFeeWaived
            ? 0
            : pricingSetupFee
          : 0;
      const shippingForValidation =
        shippingMethod === "shipping" && selectedCarrier
          ? selectedCarrier.Price
          : shippingMethod === "local_delivery"
            ? SHIPPING_OPTIONS.LOCAL_DELIVERY.price
            : 0;
      const res = await couponAPI.validate({
        code,
        email: formData.email || undefined,
        subtotal: subtotalForValidation,
        setup_fee: setupFeeForValidation,
        shipping_amount: shippingForValidation,
        is_first_order: isFirstOrder,
      });
      if (res.valid && res.discount_amount !== undefined) {
        setAppliedCoupon({
          code: res.coupon_code || code,
          discount_amount: res.discount_amount,
          message: res.message,
          discount_type: res.discount_type,
        });
        setCouponCodeInput("");
      } else {
        setCouponError(res.message || "Invalid or expired coupon.");
        setAppliedCoupon(null);
      }
    } catch (err: any) {
      setCouponError(err.message || "Could not validate coupon.");
      setAppliedCoupon(null);
    } finally {
      setApplyingCoupon(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!stripePromise) {
      setError(
        "Stripe is not configured on frontend. Set NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY and restart the frontend server.",
      );
      return;
    }

    // Validate required fields
    if (
      !formData.cityName ||
      !formData.countryName ||
      !formData.address ||
      !formData.stateName ||
      !formData.postalCode
    ) {
      setError(
        "All address fields are required: Address, City Name, State Name, Country Name, and Postal Code.",
      );
      return;
    }

    // Validate carrier selection if shipping method is 'shipping'
    if (shippingMethod === "shipping" && !selectedCarrier) {
      setError("Please select a carrier for shipping.");
      return;
    }
    // Validate Local Delivery eligibility (Regina, SK only)
    if (shippingMethod === "local_delivery" && localDeliveryEligible !== true) {
      setError(
        "Local Delivery is only available in Regina, SK. Enter a Regina postal code (S4...) and click Check.",
      );
      return;
    }

    // Ensure we have location IDs before creating order (only needed for shipping, not pickup or local_delivery)
    let finalFormData = { ...formData };
    if (
      shippingMethod === "shipping" &&
      (!finalFormData.cityId ||
        !finalFormData.stateId ||
        !finalFormData.countryId)
    ) {
      setLoading(true);
      setError("Validating address... Please wait.");

      try {
        console.log(
          "[Checkout] Fetching location IDs before order creation...",
        );
        const locationResult = await shippingAPI.getLocationIds({
          city: finalFormData.cityName,
          state: finalFormData.stateName,
          country: finalFormData.countryName,
          address: finalFormData.address,
          postalCode: finalFormData.postalCode,
        });

        if (locationResult.Success) {
          finalFormData = {
            ...finalFormData,
            cityId: locationResult.CityId,
            stateId: locationResult.StateId,
            countryId: locationResult.CountryId,
          };
          // Update formData state as well
          setFormData(finalFormData);
          console.log("[Checkout] ✅ Got location IDs before order creation:", {
            CityId: locationResult.CityId,
            StateId: locationResult.StateId,
            CountryId: locationResult.CountryId,
            Source: locationResult.Source,
          });
        } else {
          setError(
            "Could not validate address. Please check your address details.",
          );
          setLoading(false);
          return;
        }
      } catch (error: any) {
        console.error(
          "[Checkout] Error fetching location IDs before order:",
          error,
        );
        setError("Failed to validate address. Please try again.");
        setLoading(false);
        return;
      }
    }

    setLoading(true);
    setError("");

    try {
      const totalCents = Math.round(totalToCharge * 100);
      if (totalCents < 50) {
        setError("Order total must be at least $0.50.");
        setLoading(false);
        return;
      }

      const serverCheckoutPayload = {
        formData: finalFormData,
        items: items.map((i) => ({
          design_id: i.design_id,
          quantity: i.quantity,
          price: i.price,
          orderType: i.orderType,
          design: i.design
            ? { design_json: i.design.design_json }
            : undefined,
        })),
        shippingMethod,
        selectedCarrier: selectedCarrier ? selectedCarrier : null,
        appliedCoupon: appliedCoupon
          ? {
              code: appliedCoupon.code,
              discount_amount: appliedCoupon.discount_amount,
              discount_type: appliedCoupon.discount_type,
            }
          : null,
        notes: orderNotes.trim() || "",
        isFirstOrder,
        setupFeeWaived,
        checkoutSetupFeeNominal:
          isFirstOrder && hasCustomLabelItems
            ? setupFeeWaived
              ? 0
              : pricingSetupFee
            : 0,
        boxConfig: {
          boxLength: boxConfig.boxLength,
          boxWidth: boxConfig.boxWidth,
          boxHeight: boxConfig.boxHeight,
          weightPerCase: boxConfig.weightPerCase,
          bottlesPerCase: boxConfig.bottlesPerCase,
        },
        pricingSetupFee,
      };

      const pendingRes = (await checkoutAPI.savePending(
        serverCheckoutPayload as unknown as Record<string, unknown>,
      )) as { pendingId?: string; id?: string };
      const pendingCheckoutId =
        pendingRes.pendingId || pendingRes.id || "";

      const { clientSecret, paymentIntentId: piId } =
        await paymentAPI.createPaymentIntent({
          amount: totalCents,
          currency: "cad",
          metadata: { customer_email: finalFormData.email || "" },
          ...(pendingCheckoutId
            ? { pendingCheckoutId }
            : {}),
        });
      if (!clientSecret || !piId) {
        setError("Could not start payment. Please try again.");
        setLoading(false);
        return;
      }

      if (pendingCheckoutId) {
        try {
          await checkoutAPI.linkPending(pendingCheckoutId, piId);
        } catch (linkErr) {
          console.warn("[Checkout] linkPending failed:", linkErr);
        }
      }

      pendingFormDataRef.current = finalFormData;
      setPaymentClientSecret(clientSecret);
      setPaymentIntentId(piId);
      // Persist for Stripe redirect (e.g. 3DS) — server also stores snapshot by paymentIntentId
      try {
        sessionStorage.setItem(
          CHECKOUT_PENDING_KEY,
          JSON.stringify({
            formData: finalFormData,
            paymentIntentId: piId,
            shippingMethod,
            selectedCarrier: selectedCarrier ? selectedCarrier : null,
            items: items.map((i) => ({
              design_id: i.design_id,
              quantity: i.quantity,
              price: i.price,
              orderType: i.orderType,
              design: i.design
                ? { design_json: i.design.design_json }
                : undefined,
            })),
            appliedCoupon: appliedCoupon
              ? {
                  code: appliedCoupon.code,
                  discount_amount: appliedCoupon.discount_amount,
                  discount_type: appliedCoupon.discount_type,
                }
              : null,
            notes: orderNotes.trim() || "",
            isFirstOrder,
            setupFeeWaived,
            checkoutSetupFeeNominal:
              isFirstOrder && hasCustomLabelItems
                ? setupFeeWaived
                  ? 0
                  : pricingSetupFee
                : 0,
          }),
        );
      } catch (_) {}
    } catch (err: any) {
      setError(err.message || "Failed to start payment. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const completeOrderAfterPayment = async (
    piId: string,
    fromRedirect?: CheckoutPendingPayment,
  ) => {
    const orderItems = fromRedirect?.items ?? items;

    setIsPlacingOrder(true);
    setLoading(true);
    setError("");
    try {
      const validItems = orderItems.filter(
        (item) =>
          item.design_id && !String(item.design_id).startsWith("local-"),
      );
      if (validItems.length === 0) {
        setError(
          "No valid items to order. Designs must be saved before checkout. Please add items to cart from the design page and try again.",
        );
        setLoading(false);
        return;
      }
      if (validItems.length < orderItems.length) {
        setError(
          "Some cart items were not saved and were skipped. Please remove unsaved items, add them again from the design page, then checkout.",
        );
        setLoading(false);
        return;
      }

      // Upload pending label images from IndexedDB to S3 now that payment succeeded
      if (indexedDBManager.isAvailable()) {
        for (const item of validItems) {
          if (item.orderType === "company_label") continue;
          try {
            const pendingImages = await indexedDBManager.getPendingImages(
              item.design_id,
            );
            if (pendingImages && pendingImages.label_image) {
              console.log(
                "[Checkout] Uploading images to S3 for design:",
                item.design_id,
              );
              await designAPI.uploadDesignImages(item.design_id, pendingImages);
              await indexedDBManager.removePendingImages(item.design_id);
              console.log(
                "[Checkout] S3 upload complete for design:",
                item.design_id,
              );
            }
          } catch (uploadErr: any) {
            console.error(
              "[Checkout] Failed to upload images for design:",
              item.design_id,
              uploadErr,
            );
            setError("Failed to upload design images. Please contact support.");
            setLoading(false);
            return;
          }
        }
      }

      const fin = (await checkoutAPI.finalize(piId)) as {
        success?: boolean;
        orders?: FinalizeSuccessPayload["orders"];
        alreadyCompleted?: boolean;
        message?: string;
        orderAccessToken?: string;
      };
      if (!fin?.success) {
        throw new Error(
          fin?.message || "Finalize checkout failed",
        );
      }

      persistOrderAccessTokenFromFinalize(fin);

      setCheckoutSuccessDetails({
        paymentIntentId: piId,
        orders: fin.orders || [],
        alreadyCompleted: !!fin.alreadyCompleted,
      });

      checkoutSucceededRef.current = true;
      try {
        sessionStorage.removeItem(CHECKOUT_PENDING_KEY);
      } catch (_) {}
      const paidDesignIds = orderItems
        .map((i) => String(i.design_id))
        .filter((id) => id && !id.startsWith("local-"));
      await useCartStore
        .getState()
        .removeCartItemsByDesignIdsPersisted(paidDesignIds);
      try {
        if (useCartStore.getState().items.length === 0) {
          sessionStorage.setItem("checkout_order_success", "1");
        }
      } catch (_) {}
      setItems([]);
      setPaymentClientSecret(null);
      setPaymentIntentId(null);
      pendingFormDataRef.current = null;
      setShowOrderSuccessModal(true);
    } catch (err: any) {
      setError(err.message || "Failed to place order. Please try again.");
    } finally {
      setLoading(false);
      setIsPlacingOrder(false);
    }
  };

  const handleSuccessBackHome = useCallback(() => {
    setSuccessNavLoading("home");
    checkoutSucceededRef.current = false;
    setShowOrderSuccessModal(false);
    setCheckoutSuccessDetails(null);
    router.push("/");
  }, [router]);

  const handleSuccessMyOrders = useCallback(() => {
    setSuccessNavLoading("orders");
    checkoutSucceededRef.current = false;
    setShowOrderSuccessModal(false);
    setCheckoutSuccessDetails(null);
    router.push("/orders");
  }, [router]);

  // Line items (bottles, caps, shrink) — setup fee added below for first-time custom-label checkout only
  const subtotal = items.reduce((sum, item) => sum + item.price, 0);
  const wouldApplySetupFee =
    isFirstOrder && hasCustomLabelItems && pricingSetupFee > 0;
  const setupFeeCharged =
    wouldApplySetupFee && !setupFeeWaived ? pricingSetupFee : 0;
  const LOCAL_DELIVERY_PRICE = SHIPPING_OPTIONS.LOCAL_DELIVERY.price;
  const shippingPrice =
    shippingMethod === "shipping" && selectedCarrier
      ? selectedCarrier.Price
      : shippingMethod === "local_delivery"
        ? LOCAL_DELIVERY_PRICE
        : 0;
  const discountAmount = appliedCoupon?.discount_amount ?? 0;
  const totalBeforeDiscount = subtotal + setupFeeCharged + shippingPrice;
  const total = Math.max(0, totalBeforeDiscount - discountAmount);
  const totalToCharge =
    shippingMethod === "shipping" && selectedCarrier
      ? Math.max(
          0,
          subtotal + setupFeeCharged + selectedCarrier.Price - discountAmount,
        )
      : shippingMethod === "local_delivery"
        ? Math.max(
            0,
            subtotal + setupFeeCharged + LOCAL_DELIVERY_PRICE - discountAmount,
          )
        : total;

  if (
    items.length === 0 &&
    !showOrderSuccessModal &&
    !checkoutSucceededRef.current &&
    !isPlacingOrder
  ) {
    return null;
  }

  return (
    <div
      className="min-h-screen p-3 sm:p-4 transition-colors"
      style={{ backgroundColor: "var(--background)" }}
    >
      {isPlacingOrder && (
        <div
          className="fixed inset-0 z-[120] flex flex-col items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.5)" }}
          aria-live="polite"
          aria-busy="true"
        >
          <div
            className="rounded-2xl p-8 border shadow-xl flex flex-col items-center gap-4 max-w-sm w-full"
            style={{
              backgroundColor: "var(--card-bg)",
              borderColor: "var(--border-color)",
            }}
          >
            <UniversalLoader fullScreen={false} size={88} />
            <p
              className="text-base font-semibold text-center"
              style={{ color: "var(--text-primary)" }}
            >
              Completing your order…
            </p>
            <p
              className="text-xs text-center leading-relaxed"
              style={{ color: "var(--text-muted)" }}
            >
              Confirming payment and creating your order. Please don’t close
              this page.
            </p>
          </div>
        </div>
      )}
      <div className="max-w-6xl mx-auto">
        <div className="flex justify-between items-center gap-2 mb-4 sm:mb-6">
          <h1
            className="text-xl sm:text-3xl font-bold transition-colors"
            style={{ color: "var(--text-primary)" }}
          >
            Checkout
          </h1>
          <button
            onClick={() => router.push("/cart")}
            className="shrink-0 px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-base border rounded-lg transition-colors"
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
            Back to Cart
          </button>
        </div>

        {error && (
          <div
            className="border rounded-lg px-3 sm:px-4 py-2.5 sm:py-3 mb-3 sm:mb-4 text-sm transition-colors"
            style={{
              backgroundColor: "rgba(239, 68, 68, 0.2)",
              borderColor: "rgba(239, 68, 68, 0.5)",
              color: "#fca5a5",
            }}
          >
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
          {/* Form: second on mobile (order-2), first column on desktop (lg:order-1) */}
          <div className="lg:col-span-2 order-2 lg:order-1">
            {paymentClientSecret && stripePromise && paymentIntentId ? (
              <div
                className="border rounded-lg shadow-lg p-4 sm:p-6 space-y-3 sm:space-y-4 transition-colors"
                style={{
                  backgroundColor: "var(--card-bg)",
                  borderColor: "var(--border-color)",
                }}
              >
                <h2
                  className="text-lg sm:text-xl font-semibold mb-3 sm:mb-4 transition-colors"
                  style={{ color: "var(--text-primary)" }}
                >
                  Payment
                </h2>
                <Elements
                  stripe={stripePromise}
                  options={{
                    clientSecret: paymentClientSecret,
                    appearance: { theme: "stripe" },
                  }}
                >
                  <CheckoutPaymentForm
                    paymentIntentId={paymentIntentId}
                    amountLabel={`$${totalToCharge.toFixed(2)} CAD`}
                    onSuccess={completeOrderAfterPayment}
                    onCancel={() => {
                      setPaymentClientSecret(null);
                      setPaymentIntentId(null);
                    }}
                    loading={loading}
                    returnUrl="/checkout"
                  />
                </Elements>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                className="border rounded-lg shadow-lg p-4 sm:p-6 space-y-3 sm:space-y-4 transition-colors"
                style={{
                  backgroundColor: "var(--card-bg)",
                  borderColor: "var(--border-color)",
                }}
              >
                <h2
                  className="text-base sm:text-xl font-semibold mb-3 sm:mb-4 transition-colors"
                  style={{ color: "var(--text-primary)" }}
                >
                  Shipping Information
                </h2>

                <div>
                  <label
                    className="block text-xs sm:text-sm font-medium mb-0.5 sm:mb-1 transition-colors"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Company Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.company_name}
                    onChange={(e) =>
                      setFormData({ ...formData, company_name: e.target.value })
                    }
                    className="w-full px-3 sm:px-4 py-1.5 sm:py-2 text-sm border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                    style={{
                      backgroundColor: "var(--input-bg)",
                      borderColor: "var(--input-border)",
                      color: "var(--text-primary)",
                    }}
                    placeholder="Enter company name"
                  />
                </div>

                <div>
                  <label
                    className="block text-xs sm:text-sm font-medium mb-0.5 sm:mb-1 transition-colors"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.full_name}
                    onChange={(e) =>
                      setFormData({ ...formData, full_name: e.target.value })
                    }
                    className="w-full px-3 sm:px-4 py-1.5 sm:py-2 text-sm border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                    style={{
                      backgroundColor: "var(--input-bg)",
                      borderColor: "var(--input-border)",
                      color: "var(--text-primary)",
                    }}
                    placeholder="Enter full name"
                  />
                </div>

                <div>
                  <label
                    className="block text-xs sm:text-sm font-medium mb-0.5 sm:mb-1 transition-colors"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) =>
                      setFormData({ ...formData, email: e.target.value })
                    }
                    className="w-full px-3 sm:px-4 py-1.5 sm:py-2 text-sm border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                    style={{
                      backgroundColor: "var(--input-bg)",
                      borderColor: "var(--input-border)",
                      color: "var(--text-primary)",
                    }}
                    placeholder="Enter email address"
                  />
                </div>

                <div>
                  <label
                    className="block text-xs sm:text-sm font-medium mb-0.5 sm:mb-1 transition-colors"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={formData.phone}
                    onChange={(e) =>
                      setFormData({ ...formData, phone: e.target.value })
                    }
                    className="w-full px-3 sm:px-4 py-1.5 sm:py-2 text-sm border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                    style={{
                      backgroundColor: "var(--input-bg)",
                      borderColor: "var(--input-border)",
                      color: "var(--text-primary)",
                    }}
                    placeholder="Enter phone number"
                  />
                </div>

                <div className="relative">
                  <label
                    className="block text-xs sm:text-sm font-medium mb-0.5 sm:mb-1 transition-colors"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Address *
                  </label>
                  <input
                    ref={addressInputRef}
                    type="text"
                    required
                    value={addressSearchQuery || formData.address}
                    onChange={(e) => {
                      const value = e.target.value;
                      setAddressSearchQuery(value);
                      setFormData({ ...formData, address: value });
                    }}
                    onFocus={() => {
                      if (addressSuggestions.length > 0) {
                        setShowSuggestions(true);
                      }
                    }}
                    onBlur={() => {
                      // Delay to allow click on suggestion
                      setTimeout(() => setShowSuggestions(false), 200);
                    }}
                    className="w-full px-3 sm:px-4 py-1.5 sm:py-2 text-sm border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                    style={{
                      backgroundColor: "var(--input-bg)",
                      borderColor: "var(--input-border)",
                      color: "var(--text-primary)",
                    }}
                    placeholder="Start typing address (e.g., 123 Main Street)"
                  />
                  {loadingAddresses && (
                    <div className="absolute right-3 top-1/2 transform -translate-y-1/2 mt-6">
                      <div className="animate-spin rounded-full h-4 w-4 border-2 border-[#4DB64F] border-t-transparent"></div>
                    </div>
                  )}
                  {showSuggestions && addressSuggestions.length > 0 && (
                    <div
                      className="absolute z-50 w-full mt-1 border rounded-lg shadow-lg max-h-60 overflow-y-auto"
                      style={{
                        backgroundColor: "var(--card-bg)",
                        borderColor: "var(--border-color)",
                      }}
                    >
                      {addressSuggestions.map((suggestion, index) => (
                        <div
                          key={index}
                          onClick={() => handleAddressSelect(suggestion)}
                          className="px-4 py-2 cursor-pointer hover:bg-opacity-50 transition-colors"
                          style={{
                            backgroundColor: "var(--hover-bg)",
                            color: "var(--text-primary)",
                          }}
                          onMouseDown={(e) => e.preventDefault()} // Prevent blur
                        >
                          <div className="font-medium">
                            {suggestion.Address}
                          </div>
                          <div className="text-sm opacity-75">
                            {suggestion.CityName}, {suggestion.StateName}{" "}
                            {suggestion.PostalCode}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {/* {noAddressesFound && addressSearchQuery.length >= 3 && (
                  <div 
                    className="mt-1 px-3 py-2 text-sm rounded-lg"
                    style={{ 
                      backgroundColor: 'var(--card-bg)', 
                      borderColor: 'var(--border-color)',
                      color: 'var(--text-secondary)',
                      border: '1px solid'
                    }}
                  >
                    No addresses found matching "{addressSearchQuery}". Please try a different search or enter address manually.
                  </div>
                )} */}
                </div>

                <div>
                  <label
                    className="block text-xs sm:text-sm font-medium mb-0.5 sm:mb-1 transition-colors"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Shipping Address 2 (Optional)
                  </label>
                  <input
                    type="text"
                    value={formData.address2}
                    onChange={(e) =>
                      setFormData({ ...formData, address2: e.target.value })
                    }
                    className="w-full px-3 sm:px-4 py-1.5 sm:py-2 text-sm border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                    style={{
                      backgroundColor: "var(--input-bg)",
                      borderColor: "var(--input-border)",
                      color: "var(--text-primary)",
                    }}
                    placeholder="Enter additional address (optional)"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <label
                      className="block text-xs sm:text-sm font-medium mb-0.5 sm:mb-1 transition-colors"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Postal Code *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.postalCode}
                      onChange={(e) =>
                        setFormData({ ...formData, postalCode: e.target.value })
                      }
                      className="w-full px-3 sm:px-4 py-1.5 sm:py-2 text-sm border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                      style={{
                        backgroundColor: "var(--input-bg)",
                        borderColor: "var(--input-border)",
                        color: "var(--text-primary)",
                      }}
                      placeholder="Enter postal code"
                    />
                  </div>

                  <div>
                    <label
                      className="block text-xs sm:text-sm font-medium mb-0.5 sm:mb-1 transition-colors"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      City Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.cityName}
                      onChange={(e) =>
                        setFormData({ ...formData, cityName: e.target.value })
                      }
                      className="w-full px-3 sm:px-4 py-1.5 sm:py-2 text-sm border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                      style={{
                        backgroundColor: "var(--input-bg)",
                        borderColor: "var(--input-border)",
                        color: "var(--text-primary)",
                      }}
                      placeholder="Enter city name"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <label
                      className="block text-xs sm:text-sm font-medium mb-0.5 sm:mb-1 transition-colors"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Province Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.stateName}
                      onChange={(e) =>
                        setFormData({ ...formData, stateName: e.target.value })
                      }
                      className="w-full px-3 sm:px-4 py-1.5 sm:py-2 text-sm border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                      style={{
                        backgroundColor: "var(--input-bg)",
                        borderColor: "var(--input-border)",
                        color: "var(--text-primary)",
                      }}
                      placeholder="Enter Province name"
                    />
                  </div>

                  <div>
                    <label
                      className="block text-xs sm:text-sm font-medium mb-0.5 sm:mb-1 transition-colors"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Country Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.countryName}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          countryName: e.target.value,
                        })
                      }
                      className="w-full px-3 sm:px-4 py-1.5 sm:py-2 text-sm border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                      style={{
                        backgroundColor: "var(--input-bg)",
                        borderColor: "var(--input-border)",
                        color: "var(--text-primary)",
                      }}
                      placeholder="Enter country name"
                    />
                  </div>
                </div>

                {/* Delivery Method Selection: Shipping, Pick Up, or Local Delivery (Regina, SK) */}
                <div>
                  <label
                    className="block text-xs sm:text-sm font-medium mb-0.5 sm:mb-1 transition-colors"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Delivery Method *
                  </label>
                  <select
                    value={shippingMethod}
                    onChange={(e) => {
                      const v = e.target.value as ShippingMethod;
                      setShippingMethod(v);
                      if (v !== "local_delivery")
                        setSelectedCarrier(v === "shipping" ? null : null);
                    }}
                    className="w-full px-3 sm:px-4 py-1.5 sm:py-2 text-sm border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                    style={{
                      backgroundColor: "var(--input-bg)",
                      borderColor: "var(--input-border)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <option value="pickup">
                      {SHIPPING_OPTIONS.PICKUP.name}
                    </option>
                    <option value="shipping">Shipping (Carrier Rates)</option>
                    <option value="local_delivery">
                      {SHIPPING_OPTIONS.LOCAL_DELIVERY.name} — $50 (Regina, SK
                      only)
                    </option>
                  </select>
                  {/* Local Delivery: postal code check — only visible when Local Delivery is selected */}
                  {shippingMethod === "local_delivery" && (
                    <div
                      className="mt-2 sm:mt-3 p-2.5 sm:p-3 border rounded-lg"
                      style={{
                        backgroundColor: "var(--card-bg)",
                        borderColor: "var(--border-color)",
                      }}
                    >
                      <p
                        className="text-xs sm:text-sm font-medium mb-1.5 sm:mb-2 transition-colors"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        Local Delivery (only available in Regina, SK — $50)
                      </p>
                      <div className="flex flex-wrap gap-2 items-end">
                        <div className="flex-1 min-w-[140px]">
                          <label
                            className="block text-xs mb-1 transition-colors"
                            style={{ color: "var(--text-muted)" }}
                          >
                            Enter postal code to check availability
                          </label>
                          <input
                            type="text"
                            value={localDeliveryPostalInput}
                            onChange={(e) => {
                              setLocalDeliveryPostalInput(
                                e.target.value.trim().toUpperCase().slice(0, 7),
                              );
                              setLocalDeliveryEligible(null);
                            }}
                            placeholder="e.g. S4P 0A1"
                            className="w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#4DB64F]"
                            style={{
                              backgroundColor: "var(--input-bg)",
                              borderColor: "var(--input-border)",
                              color: "var(--text-primary)",
                            }}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const pc = localDeliveryPostalInput
                              .trim()
                              .replace(/\s/g, "");
                            if (!pc) {
                              setLocalDeliveryEligible(null);
                              return;
                            }
                            setLocalDeliveryEligible(isReginaPostalCode(pc));
                          }}
                          className="px-4 py-2 rounded-lg text-sm font-medium text-white transition-colors"
                          style={{ backgroundColor: "#4DB64F" }}
                        >
                          Check
                        </button>
                      </div>
                      {localDeliveryEligible === true && (
                        <p
                          className="mt-2 text-sm font-medium"
                          style={{ color: "#22c55e" }}
                        >
                          ✓ Available in your area (Regina, SK). You can proceed
                          to payment — $50.
                        </p>
                      )}
                      {localDeliveryEligible === false && (
                        <p
                          className="mt-2 text-sm"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          Only available in Regina, SK. Postal codes in Regina
                          start with S4.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Carrier Rates Selection */}
                {shippingMethod === "shipping" && (
                  <div
                    className="border rounded-lg p-3 sm:p-4 transition-colors"
                    style={{
                      backgroundColor: "var(--card-bg)",
                      borderColor: "var(--border-color)",
                    }}
                  >
                    <h3
                      className="text-xs sm:text-sm font-medium mb-2 transition-colors"
                      style={{ color: "var(--text-primary)" }}
                    >
                      Select shipping method
                    </h3>

                    {loadingRates && (
                      <div
                        className="text-center py-3 text-xs sm:text-sm transition-colors"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        Loading carrier rates...
                      </div>
                    )}

                    {ratesError && (
                      <div
                        className="mb-3 p-3 rounded-lg transition-colors"
                        style={{
                          backgroundColor: "rgba(239, 68, 68, 0.2)",
                          borderColor: "rgba(239, 68, 68, 0.5)",
                          color: "#fca5a5",
                        }}
                      >
                        {ratesError}
                      </div>
                    )}

                    {!loadingRates &&
                      !ratesError &&
                      carrierRates.length === 0 &&
                      formData.cityId > 0 && (
                        <div
                          className="text-xs sm:text-sm transition-colors"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          Complete the address above to see carrier rates.
                        </div>
                      )}

                    {!loadingRates && carrierRates.length > 0 && (
                      <div className="space-y-2">
                        {carrierRates.map((rate, index) => {
                          // Handle both "TransitDays" as string and number
                          const transitDays =
                            rate.TransitDays !== undefined &&
                            rate.TransitDays !== null
                              ? String(rate.TransitDays)
                              : "N/A";
                          const isTransitDaysOne = transitDays === "1";

                          return (
                            <label
                              key={rate.CarrierId || index}
                              className={`flex items-center p-2.5 sm:p-3 border rounded-lg cursor-pointer transition-colors ${
                                selectedCarrier?.CarrierId === rate.CarrierId
                                  ? "ring-2 ring-[#4DB64F]"
                                  : ""
                              }`}
                              style={{
                                backgroundColor:
                                  selectedCarrier?.CarrierId === rate.CarrierId
                                    ? "rgba(77, 182, 79, 0.1)"
                                    : "var(--input-bg)",
                                borderColor:
                                  selectedCarrier?.CarrierId === rate.CarrierId
                                    ? "#4DB64F"
                                    : "var(--input-border)",
                              }}
                            >
                              <input
                                type="radio"
                                name="carrier"
                                value={rate.CarrierId}
                                checked={
                                  selectedCarrier?.CarrierId === rate.CarrierId
                                }
                                onChange={() => setSelectedCarrier(rate)}
                                className="mr-3"
                              />
                              <div className="flex-1 min-w-0">
                                <div
                                  className="font-medium text-xs sm:text-sm transition-colors"
                                  style={{ color: "var(--text-primary)" }}
                                >
                                  {rate.CarrierName} {rate.ServiceName || ""}
                                </div>
                                <div
                                  className="text-[11px] sm:text-xs transition-colors"
                                  style={{ color: "var(--text-secondary)" }}
                                >
                                  {transitDays}{" "}
                                  {isTransitDaysOne ? "day" : "days"} •{" "}
                                  {rate.Currency || "CAD"} $
                                  {(rate.Price || 0).toFixed(2)}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Design approval for custom-label orders only */}
                {hasCustomLabelItems && (
                  <div
                    className="pt-4 sm:pt-5 mt-4 sm:mt-5 border-t transition-colors"
                    style={{ borderColor: "var(--border-color)" }}
                  >
                    <label
                      className="flex gap-3 cursor-pointer select-none"
                      htmlFor="design-approval-checkbox"
                    >
                      <input
                        id="design-approval-checkbox"
                        type="checkbox"
                        checked={designApprovalConfirmed}
                        onChange={(e) =>
                          setDesignApprovalConfirmed(e.target.checked)
                        }
                        aria-describedby="design-confirm-hint"
                        className="mt-0.5 shrink-0 w-4 h-4 rounded border cursor-pointer accent-[#4DB64F] focus:outline-none focus:ring-2 focus:ring-[#4DB64F]/25 focus:ring-offset-2 transition-shadow"
                        style={{ borderColor: "var(--border-color)" }}
                      />
                      <span
                        className="text-xs sm:text-sm leading-relaxed"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        I understand the label is a visual mock-up and the final
                        product may vary. No changes after approval. I agree to
                        the{" "}
                        <a
                          href="/terms"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline underline-offset-2 hover:opacity-80 transition-opacity"
                          style={{ color: "#4DB64F" }}
                          onClick={(e) => e.stopPropagation()}
                          title="Opens in new tab"
                        >
                          Terms and Conditions
                        </a>
                        .
                      </span>
                    </label>
                    {!designApprovalConfirmed && (
                      <p
                        id="design-confirm-hint"
                        className="text-[11px] sm:text-xs mt-1.5 pl-7"
                        style={{ color: "var(--text-muted)" }}
                      >
                        Check to continue to payment
                      </p>
                    )}
                  </div>
                )}

                {/* Continue to payment: pickup always; shipping when carrier selected; local_delivery when eligible */}
                {shippingMethod === "shipping" &&
                (carrierRates.length === 0 || !selectedCarrier) ? (
                  <div
                    className="mt-3 p-3 sm:p-4 rounded-lg border text-center transition-colors"
                    style={{
                      backgroundColor: "var(--input-bg)",
                      borderColor: "var(--border-color)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    <p className="text-xs sm:text-sm font-normal">
                      {carrierRates.length === 0
                        ? "Complete your address to see carrier options, then select a carrier to continue."
                        : "Select a carrier above to continue to payment."}
                    </p>
                  </div>
                ) : shippingMethod === "local_delivery" &&
                  localDeliveryEligible !== true ? (
                  <div
                    className="mt-3 p-3 sm:p-4 rounded-lg border text-center transition-colors"
                    style={{
                      backgroundColor: "var(--input-bg)",
                      borderColor: "var(--border-color)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    <p className="text-xs sm:text-sm font-normal">
                      Enter a Regina, SK postal code (S4...) above and click
                      Check to enable Local Delivery.
                    </p>
                  </div>
                ) : (
                  <button
                    type="submit"
                    disabled={
                      loading ||
                      (hasCustomLabelItems && !designApprovalConfirmed)
                    }
                    className="w-full bg-[#4DB64F] text-white py-2.5 sm:py-3 text-sm sm:text-base rounded-lg hover:bg-[#45a049] disabled:opacity-50 disabled:cursor-not-allowed font-semibold mt-3 sm:mt-4 transition-colors touch-manipulation"
                  >
                    {loading ? "Creating payment..." : "Continue to payment"}
                  </button>
                )}
              </form>
            )}
          </div>

          {/* Order Summary: first on mobile (order-1), second column on desktop (lg:order-2) */}
          <div className="lg:col-span-1 order-1 lg:order-2">
            <div
              className="border rounded-lg shadow-lg p-4 sm:p-6 lg:sticky lg:top-4 transition-colors"
              style={{
                backgroundColor: "var(--card-bg)",
                borderColor: "var(--border-color)",
              }}
            >
              <h2
                className="text-base sm:text-xl font-semibold mb-3 sm:mb-4 transition-colors"
                style={{ color: "var(--text-primary)" }}
              >
                Order Summary
              </h2>
              <div className="space-y-2 sm:space-y-3 mb-3 sm:mb-4">
                {items.map((item) => {
                  const cases = Math.ceil(
                    item.quantity / (boxConfig.bottlesPerCase || 30),
                  );
                  return (
                    <div
                      key={item.design_id}
                      className="space-y-1 sm:space-y-2"
                    >
                      <div
                        className="flex justify-between text-xs sm:text-sm transition-colors"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        <span>
                          {item.orderType === "company_label" ||
                          item?.design?.design_json?.isCompanyStandard
                            ? `500ml Standard Bottles x${item.quantity}`
                            : `500ml Custom Bottles x${item.quantity}`}
                        </span>
                        <span
                          className="font-medium transition-colors"
                          style={{ color: "var(--text-primary)" }}
                        >
                          ${item.price.toFixed(2)}
                        </span>
                      </div>
                      {item.capColor && item.capColor !== "white" && (
                        <div
                          className="flex justify-between text-xs ml-4 transition-colors"
                          style={{ color: "var(--text-muted)" }}
                        >
                          <span>Cap Color ({item.capColor})</span>
                          <span>Included</span>
                        </div>
                      )}
                      <div
                        className="flex justify-between text-xs ml-4 transition-colors"
                        style={{ color: "var(--text-muted)" }}
                      >
                        <span>Box ({cases} cases, required)</span>
                        <span>Included</span>
                      </div>
                    </div>
                  );
                })}

                <div
                  className="flex justify-between text-xs sm:text-sm transition-colors"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <span>Subtotal</span>
                  <span
                    className="font-medium transition-colors"
                    style={{ color: "var(--text-primary)" }}
                  >
                    ${subtotal.toFixed(2)}
                  </span>
                </div>

                {wouldApplySetupFee && (
                  <>
                    <div
                      className="flex justify-between text-xs sm:text-sm transition-colors"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <span>One-time setup fee</span>
                      <span
                        className="font-medium transition-colors text-right"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {setupFeeWaived ? (
                          <>
                            <span className="line-through opacity-70 mr-1.5">
                              ${pricingSetupFee.toFixed(2)}
                            </span>
                            <span>$0.00</span>
                          </>
                        ) : (
                          `$${pricingSetupFee.toFixed(2)}`
                        )}
                      </span>
                    </div>
                    {setupFeeWaived && (
                      <div
                        className="flex flex-col gap-1.5 rounded-md px-2 py-2 text-xs bg-amber-200"
                        style={{
                
                          color: "#000000",
                        }}
                        aria-live="polite"
                      >
                        <div className="flex items-center justify-between gap-2 font-medium">
                          <span>Limited offer</span>
                          <span
                            className="shrink-0 rounded-md px-2.5 py-1 text-sm font-extrabold tabular-nums tracking-wide shadow-md ring-2 ring-black/25"
                            style={{
                              backgroundColor: "#000000",
                              color: "#fef08a",
                              boxShadow:
                                "0 2px 8px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.12)",
                            }}
                          >
                            {orderSummaryTimerDisplay}
                          </span>
                        </div>
                        <p
                          className="text-[10px] sm:text-[11px] leading-snug opacity-90 border-t border-black/15 pt-1.5"
                          style={{ color: "#171717" }}
                        >
                          Your one-time setup fee is waived during this
                          promotion. Finish checkout before the countdown ends to
                          lock in this price — display only, does not change
                          taxes or shipping.
                        </p>
                      </div>
                    )}
                  </>
                )}

                <div
                  className="flex justify-between text-xs sm:text-sm transition-colors"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <span>Shipping</span>
                  <span
                    className="font-medium transition-colors"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {shippingMethod === "pickup"
                      ? "Pick-up (Free)"
                      : shippingMethod === "shipping"
                        ? selectedCarrier
                          ? `${selectedCarrier.Currency} ${selectedCarrier.Price.toFixed(2)}`
                          : "Select carrier"
                        : shippingMethod === "local_delivery"
                          ? `Local Delivery (Regina, SK) — $${shippingPrice.toFixed(2)}`
                          : `$${shippingPrice.toFixed(2)}`}
                  </span>
                </div>

                {/* Coupon code */}
                <div
                  className="pt-1.5 sm:pt-2 border-t"
                  style={{ borderColor: "var(--border-color)" }}
                >
                  {appliedCoupon ? (
                    <div className="flex justify-between items-center text-xs sm:text-sm">
                      <span style={{ color: "var(--text-secondary)" }}>
                        Discount ({appliedCoupon.code})
                      </span>
                      <span
                        className="font-medium"
                        style={{ color: "#22c55e" }}
                      >
                        -${appliedCoupon.discount_amount.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAppliedCoupon(null)}
                        className="text-xs underline ml-2"
                        style={{ color: "var(--text-muted)" }}
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <div className="flex gap-1.5 sm:gap-2 flex-wrap">
                      <input
                        type="text"
                        value={couponCodeInput}
                        onChange={(e) =>
                          setCouponCodeInput(e.target.value.toUpperCase())
                        }
                        placeholder="Coupon code"
                        className="flex-1 min-w-[100px] sm:min-w-[120px] px-2.5 sm:px-3 py-1.5 sm:py-2 border rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#4DB64F]"
                        style={{
                          backgroundColor: "var(--input-bg)",
                          borderColor: "var(--input-border)",
                          color: "var(--text-primary)",
                        }}
                      />
                      <button
                        type="button"
                        onClick={handleApplyCoupon}
                        disabled={applyingCoupon}
                        className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-medium text-white disabled:opacity-50"
                        style={{ backgroundColor: "#4DB64F" }}
                      >
                        {applyingCoupon ? "Applying..." : "Apply"}
                      </button>
                    </div>
                  )}
                  {couponError && (
                    <p className="text-xs mt-1" style={{ color: "#ef4444" }}>
                      {couponError}
                    </p>
                  )}
                </div>

                <div
                  className="border-t pt-2 sm:pt-3 flex justify-between text-base sm:text-lg font-semibold transition-colors"
                  style={{
                    borderColor: "var(--border-color)",
                    color: "var(--text-primary)",
                  }}
                >
                  <span>Total</span>
                  <span>
                    {shippingMethod === "shipping" && selectedCarrier
                      ? `${selectedCarrier.Currency} ${totalToCharge.toFixed(2)}`
                      : shippingMethod === "local_delivery"
                        ? `$${totalToCharge.toFixed(2)} CAD`
                        : `$${total.toFixed(2)}`}
                  </span>
                </div>

                <p
                  className="text-xs mt-2 transition-colors"
                  style={{ color: "var(--text-muted)" }}
                >
                  * Pricing subject to tax. Deposit and Enviro included.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Payment success — details from POST /checkout/finalize */}
      {showOrderSuccessModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 backdrop-blur-sm"
            style={{ backgroundColor: "rgba(0, 0, 0, 0.5)" }}
            onClick={() => {
              checkoutSucceededRef.current = false;
              setShowOrderSuccessModal(false);
            }}
          />
          <div
            className="relative w-full max-w-md rounded-2xl shadow-2xl p-6 sm:p-8 text-center overflow-hidden"
            style={{
              backgroundColor: "var(--card-bg)",
              borderColor: "var(--border-color)",
              border: "1px solid",
              animation: "successModalIn 0.4s ease-out",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <style>{`
              @keyframes successModalIn {
                0% { opacity: 0; transform: scale(0.85); }
                100% { opacity: 1; transform: scale(1); }
              }
              @keyframes successIconPop {
                0% { transform: scale(0); opacity: 0; }
                55% { transform: scale(1.15); opacity: 1; }
                100% { transform: scale(1); opacity: 1; }
              }
              @keyframes successCheckIn {
                0% { stroke-dashoffset: 48; opacity: 0; }
                50% { opacity: 1; }
                100% { stroke-dashoffset: 0; opacity: 1; }
              }
            `}</style>
            <div
              className="mx-auto w-20 h-20 mb-6 flex items-center justify-center"
              style={{
                animation:
                  "successIconPop 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) both",
              }}
            >
              <svg viewBox="0 0 52 52" className="w-full h-full">
                <circle
                  cx="26"
                  cy="26"
                  r="24"
                  fill="none"
                  stroke="#4DB64F"
                  strokeWidth="2"
                  style={{ opacity: 0.25 }}
                />
                <path
                  fill="none"
                  stroke="#4DB64F"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray="48"
                  style={{
                    animation: "successCheckIn 0.45s ease-out 0.25s both",
                  }}
                  d="M14 27 l7 7 16-18"
                />
              </svg>
            </div>
            <h3
              className="text-xl font-bold mb-2 transition-colors"
              style={{ color: "var(--text-primary)" }}
            >
              Payment successful
            </h3>
            <p
              className="text-sm mb-3 transition-colors"
              style={{ color: "var(--text-muted)" }}
            >
              {checkoutSuccessDetails?.alreadyCompleted
                ? "Your order was already recorded for this payment."
                : "Your payment was confirmed and your order was created."}
            </p>
            {checkoutSuccessDetails?.paymentIntentId && (
              <p
                className="text-xs mb-3 font-mono break-all px-1"
                style={{ color: "var(--text-muted)" }}
              >
                Payment ref: {checkoutSuccessDetails.paymentIntentId}
              </p>
            )}
            {checkoutSuccessDetails &&
              checkoutSuccessDetails.orders.length > 0 && (
                <ul
                  className="text-left text-sm mb-4 space-y-1 rounded-lg p-3 border"
                  style={{
                    borderColor: "var(--border-color)",
                    color: "var(--text-primary)",
                  }}
                >
                  {checkoutSuccessDetails.orders.map((o, idx) => (
                    <li key={String(o._id ?? o.order_id ?? idx)}>
                      Order{" "}
                      <span className="font-semibold">
                        #{String(o.order_id ?? o._id ?? idx + 1)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            <div className="flex flex-col sm:flex-row gap-3 mt-2">
              <button
                type="button"
                disabled={!!successNavLoading}
                onClick={handleSuccessBackHome}
                className="flex-1 py-3 px-4 rounded-xl font-semibold border transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                style={{
                  borderColor: "var(--border-color)",
                  color: "var(--text-primary)",
                  backgroundColor: "var(--card-bg)",
                }}
              >
                {successNavLoading === "home" ? "Loading…" : "Back to Home"}
              </button>
              <button
                type="button"
                disabled={!!successNavLoading}
                onClick={handleSuccessMyOrders}
                className="flex-1 py-3 px-4 rounded-xl font-semibold text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ backgroundColor: "#4DB64F" }}
              >
                {successNavLoading === "orders" ? "Loading…" : "My Orders"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense fallback={<UniversalLoader />}>
      <CheckoutContent />
    </Suspense>
  );
}
