// Determine API URL - use localhost for development, production URL otherwise
const getApiUrl = () => {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL;
  }
  // Default to localhost for development
  if (
    typeof window !== "undefined" &&
    window.location.hostname === "localhost"
  ) {
    return "http://localhost:5000/api";
  }
  // Production fallback
  return "https://api.emeraldwater.ca/api";
};

const API_URL = getApiUrl();

async function request(endpoint: string, options: RequestInit = {}) {
  // Check for admin token first, then order token, then regular token
  const adminToken =
    typeof window !== "undefined" ? localStorage.getItem("adminToken") : null;
  const orderToken =
    typeof window !== "undefined" ? localStorage.getItem("orderToken") : null;
  const token =
    typeof window !== "undefined" ? localStorage.getItem("token") : null;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((options.headers as Record<string, string>) || {}),
  };

  // ngrok free tier: without this, the browser may get 200 HTML "Visit Site" instead of JSON.
  if (API_URL.includes("ngrok")) {
    headers["ngrok-skip-browser-warning"] = "69420";
  }

  // Use admin token for admin endpoints
  if (adminToken && endpoint.includes("/admin")) {
    headers["Authorization"] = `Bearer ${adminToken}`;
  }
  // Use orderToken for order endpoints (non-admin)
  else if (
    orderToken &&
    endpoint.includes("/orders") &&
    !endpoint.includes("/admin")
  ) {
    headers["Authorization"] = `Bearer ${orderToken}`;
  }
  // Use regular token for other endpoints
  else if (token && !endpoint.includes("/admin")) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const url = `${API_URL}${endpoint}`;

  try {
    const response = await fetch(url, {
      ...options,
      headers,
      // Support AbortController for request cancellation
      signal: options.signal,
    });

    if (!response.ok) {
      let errorData;
      try {
        errorData = await response.json();
      } catch {
        errorData = {
          message: `Request failed with status ${response.status}`,
        };
      }
      const error = new Error(
        errorData.message ||
          errorData.ErrorMessage ||
          `Request failed with status ${response.status}`,
      );
      (error as any).response = errorData;
      (error as any).status = response.status;
      throw error;
    }

    // Try to parse JSON response
    const contentType = response.headers.get("content-type");
    if (contentType && contentType.includes("application/json")) {
      const text = await response.text();
      if (!text || text.trim() === "") {
        console.warn("Empty response body from API");
        return {};
      }
      try {
        return JSON.parse(text);
      } catch (parseError) {
        console.error("Failed to parse JSON response:", parseError);
        console.error("Response text:", text);
        return {};
      }
    }

    // If not JSON, return empty object
    return {};
  } catch (error: any) {
    // Handle browser-level network/CORS/proxy failures (fetch throws TypeError)
    if (error.message === "Failed to fetch" || error.name === "TypeError") {
      const reason = error?.message ? ` (${error.message})` : "";
      const errorMessage = `Cannot reach API server at ${API_URL}. This can happen due to temporary network issues, CORS/proxy errors, or backend downtime${reason}.`;
      console.error("Network error:", errorMessage, error);
      throw new Error(errorMessage);
    }
    // Re-throw other errors
    throw error;
  }
}

function normalizeCartItemsForSave(items: any[]) {
  // Keep payload compact: backend only needs ids + order fields.
  return (items || []).map((item) => ({
    design_id: item.design_id,
    design: item.design?._id ? { _id: item.design._id } : undefined,
    quantity: item.quantity,
    price: item.price,
    capColor: item.capColor,
    capColorHex: item.capColorHex,
    shrinkWrap: item.shrinkWrap,
    orderType: item.orderType,
  }));
}

// Public Pricing API
export const pricingAPI = {
  getConfig: () => request("/pricing"),
};

// Auth API - OTP based authentication for order access
export const authAPI = {
  sendOTP: (email: string) =>
    request("/auth/send-otp", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  verifyOTP: (email: string, otp: string) =>
    request("/auth/verify-otp", {
      method: "POST",
      body: JSON.stringify({ email, otp }),
    }),
};

// Design API
export const designAPI = {
  saveDesign: (data: any) =>
    request("/designs", { method: "POST", body: JSON.stringify(data) }),
  getDesigns: () => request("/designs"),
  /** Canonical “company label” design for cart/checkout without the design editor */
  getCompanyStandardDesign: () => request("/designs/company-standard"),
  getDesign: (id: string) => request(`/designs/${id}`),
  deleteDesign: (id: string) => request(`/designs/${id}`, { method: "DELETE" }),
  uploadDesignImages: (
    designId: string,
    images: { label_image: string; print_pdf: string; bottle_snapshot: string },
  ) =>
    request(`/designs/${designId}/upload-images`, {
      method: "PUT",
      body: JSON.stringify(images),
    }),
};

// Payment API (Stripe)
export const paymentAPI = {
  createPaymentIntent: (data: {
    amount: number;
    currency?: string;
    metadata?: Record<string, string>;
    /** Links PaymentIntent to server-side PendingCheckout for webhook / finalize recovery */
    pendingCheckoutId?: string;
  }) =>
    request("/payment/create-payment-intent", {
      method: "POST",
      body: JSON.stringify(data),
    }),
};

/** Server-side checkout snapshot + single-call finalize (recovery after 3DS / webhook) */
export const checkoutAPI = {
  savePending: (payload: Record<string, unknown>) =>
    request("/checkout/pending", {
      method: "POST",
      body: JSON.stringify({ payload }),
    }),
  linkPending: (pendingId: string, paymentIntentId: string) =>
    request(`/checkout/pending/${encodeURIComponent(pendingId)}/link`, {
      method: "PATCH",
      body: JSON.stringify({ paymentIntentId }),
    }),
  finalize: (paymentIntentId: string, payload?: Record<string, unknown>) =>
    request("/checkout/finalize", {
      method: "POST",
      body: JSON.stringify(
        payload ? { paymentIntentId, payload } : { paymentIntentId },
      ),
    }),
};

// Order API
export const orderAPI = {
  createOrder: (data: any) =>
    request("/orders", { method: "POST", body: JSON.stringify(data) }),
  getOrders: () => request("/orders"),
  getOrdersByContact: () => {
    // No parameters needed - email comes from JWT token
    return request("/orders/search");
  },
  getOrder: (id: string) => request(`/orders/${id}`),
};

// Admin API
export const adminAPI = {
  canRegister: () => request("/admin/can-register"),
  register: (email: string, password: string, name?: string) =>
    request("/admin/register", {
      method: "POST",
      body: JSON.stringify({ email, password, name: name || "" }),
    }),
  login: (email: string, password: string) =>
    request("/admin/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  getDashboardStats: () => {
    const adminToken =
      typeof window !== "undefined" ? localStorage.getItem("adminToken") : null;
    return request("/admin/dashboard", {
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
    });
  },
  getAllOrders: () => {
    const adminToken =
      typeof window !== "undefined" ? localStorage.getItem("adminToken") : null;
    return request("/admin/orders", {
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
    });
  },
  getOrderDetails: (id: string) => {
    const adminToken =
      typeof window !== "undefined" ? localStorage.getItem("adminToken") : null;
    return request(`/admin/orders/${id}`, {
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
    });
  },
  updateOrderStatus: (id: string, status: string) => {
    const adminToken =
      typeof window !== "undefined" ? localStorage.getItem("adminToken") : null;
    return request(`/admin/orders/${id}/status`, {
      method: "PUT",
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
      body: JSON.stringify({ order_status: status }),
    });
  },
  getAllUsers: () => {
    const adminToken =
      typeof window !== "undefined" ? localStorage.getItem("adminToken") : null;
    return request("/admin/users", {
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
    });
  },
  getUserDetails: (id: string) => {
    const adminToken =
      typeof window !== "undefined" ? localStorage.getItem("adminToken") : null;
    return request(`/admin/users/${id}`, {
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
    });
  },
  changePassword: (currentPassword: string, newPassword: string) => {
    const adminToken =
      typeof window !== "undefined" ? localStorage.getItem("adminToken") : null;
    return request("/admin/change-password", {
      method: "PUT",
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },
  getShipper: () => request("/admin/shipper"),
  updateShipper: (shipperData: Record<string, unknown>) =>
    request("/admin/shipper", {
      method: "PUT",
      body: JSON.stringify(shipperData),
    }),
  getPricingConfig: () => request("/admin/pricing"),
  updatePricingConfig: (config: Record<string, unknown>) =>
    request("/admin/pricing", {
      method: "PUT",
      body: JSON.stringify(config),
    }),
  getCoupons: () => request("/admin/coupons"),
  createCoupon: (data: {
    code: string;
    description?: string;
    discount_type: "percent" | "fixed" | "waive_setup_fee";
    value?: number;
    min_order?: number;
    max_uses?: number | null;
    first_order_only?: boolean;
    valid_from?: string | null;
    valid_until?: string | null;
    active?: boolean;
  }) =>
    request("/admin/coupons", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateCoupon: (
    id: string,
    data: Partial<{
      description: string;
      discount_type: "percent" | "fixed" | "waive_setup_fee";
      value: number;
      min_order: number;
      max_uses: number | null;
      first_order_only: boolean;
      valid_from: string | null;
      valid_until: string | null;
      active: boolean;
    }>,
  ) =>
    request(`/admin/coupons/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),
  deleteCoupon: (id: string) =>
    request(`/admin/coupons/${id}`, { method: "DELETE" }),
};

// Coupon API (public - for checkout)
export const couponAPI = {
  validate: (data: {
    code: string;
    email?: string;
    subtotal: number;
    setup_fee: number;
    shipping_amount: number;
    is_first_order?: boolean;
  }) =>
    request("/coupons/validate", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  checkFirstOrder: (email: string) =>
    request(`/coupons/first-order-check?email=${encodeURIComponent(email)}`),
};

// Cart API
export const cartAPI = {
  saveCart: (email: string, items: any[]) =>
    request("/cart/save", {
      method: "POST",
      body: JSON.stringify({ email, items: normalizeCartItemsForSave(items) }),
    }),
  getCart: (email: string) => request(`/cart/${email}`),
  markCartCompleted: (email: string, orderId?: string) =>
    request("/cart/complete", {
      method: "POST",
      body: JSON.stringify({ email, order_id: orderId }),
    }),
};

// Shipping API
export const shippingAPI = {
  getShipperInfo: () => request("/shipping/shipper-info"),
  addOrEditPackage: (packageData: any) =>
    request("/shipping/package", {
      method: "POST",
      body: JSON.stringify(packageData),
    }),
  addOrEditProduct: (productData: any) =>
    request("/shipping/product", {
      method: "POST",
      body: JSON.stringify(productData),
    }),
  addressAutocomplete: (
    search: string,
    signal?: AbortSignal,
    city?: string,
    state?: string,
    country?: string,
    postalCode?: string,
  ) => {
    const params = new URLSearchParams({ search });
    if (city) params.append("city", city);
    if (state) params.append("state", state);
    if (country) params.append("country", country);
    if (postalCode) params.append("postalCode", postalCode);
    return request(`/shipping/address-autocomplete?${params.toString()}`, {
      signal,
    });
  },
  getCities: (search?: string) =>
    request(
      `/shipping/cities${search ? `?search=${encodeURIComponent(search)}` : ""}`,
    ),
  getStates: (search?: string) =>
    request(
      `/shipping/states${search ? `?search=${encodeURIComponent(search)}` : ""}`,
    ),
  getCountries: () => request("/shipping/countries"),
  getLocationIds: (data: {
    city: string;
    state: string;
    country: string;
    address?: string;
    postalCode?: string;
  }) =>
    request("/shipping/location-ids", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  getCarrierRates: (rateRequest: any) =>
    request("/shipping/carrier-rates", {
      method: "POST",
      body: JSON.stringify(rateRequest),
    }),
  saveShipment: (saveRequest: any) =>
    request("/shipping/save-shipment", {
      method: "POST",
      body: JSON.stringify(saveRequest),
    }),
  createDispatch: (orderId: string, dispatchRequest: any) => {
    const adminToken =
      typeof window !== "undefined" ? localStorage.getItem("adminToken") : null;
    return request(`/admin/orders/${orderId}/dispatch`, {
      method: "POST",
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
      body: JSON.stringify({ dispatchRequest }),
    });
  },
  getTrackingUrl: (shipmentId: string) =>
    request(`/shipping/tracking-url?shipmentId=${shipmentId}`),
};
