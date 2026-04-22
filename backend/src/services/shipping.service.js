const axios = require("axios");
const PricingConfig = require("../models/PricingConfig.model");

const getBoxConfig = async () => {
  try {
    const doc = await PricingConfig.findOne({ id: "default" });
    return {
      boxLength: doc?.boxLength ?? 40,
      boxWidth: doc?.boxWidth ?? 25,
      boxHeight: doc?.boxHeight ?? 20,
      weightPerCase: doc?.weightPerCase ?? 15,
      bottlesPerCase: doc?.bottlesPerCase ?? 30,
    };
  } catch {
    return { boxLength: 40, boxWidth: 25, boxHeight: 20, weightPerCase: 15, bottlesPerCase: 30 };
  }
};

/**
 * Our storefront sends ShipmentItems.Quantity as NUMBER OF CASES (packages), not bottles.
 * Total expected weight = cases × kg per case.
 * Used only to cap obviously inflated weights (e.g. data entry errors).
 */
const getExpectedWeightFromCaseQuantity = (quantity, weightPerCase) => {
  const cases = Math.max(1, parseInt(quantity, 10) || 1);
  const perCase = Number(weightPerCase) > 0 ? Number(weightPerCase) : 15;
  return cases * perCase;
};

/** Verbose SmartT / shipping traces — set BACKEND_VERBOSE_LOGS=true (or SHIPPING_DEBUG_LOGS=true) in .env. */
function shippingDebugLog(...args) {
  const on =
    process.env.BACKEND_VERBOSE_LOGS === "true" ||
    process.env.BACKEND_VERBOSE_LOGS === "1" ||
    process.env.SHIPPING_DEBUG_LOGS === "true" ||
    process.env.SHIPPING_DEBUG_LOGS === "1";
  if (on) console.log(...args);
}

// Get SmartT API configuration
// Doc uses /api/carrierapi for GetShipperInfo, GetCarrierRates, CreateDispatch and /api/carrierApi for GetShipper, ShipperSetting
const getSmartTConfig = () => {
  const apiKey = process.env.SMARTT_API_KEY;
  if (!apiKey) {
    throw new Error(
      "SMARTT_API_KEY is not configured in environment variables",
    );
  }

  let baseUrl;
  if (process.env.SMARTT_API_URL) {
    baseUrl = process.env.SMARTT_API_URL.endsWith("/api/carrierapi")
      ? process.env.SMARTT_API_URL
      : process.env.SMARTT_API_URL.endsWith("/api/carrierApi")
        ? process.env.SMARTT_API_URL
        : `${process.env.SMARTT_API_URL.replace(/\/$/, "")}/api/carrierapi`;
  } else {
    baseUrl = "https://api.sandbox.smarttshipping.ca/api/carrierapi";
  }

  // Doc (smarttshiping.txt): GetShipper and ShipperSetting use /api/carrierApi (capital A)
  const baseUrlCarrierApi = baseUrl.replace(
    /\/api\/carrierapi\/?$/i,
    "/api/carrierApi",
  );

  return { apiKey, baseUrl, baseUrlCarrierApi };
};

// Get PackageId and ProductId from environment or use defaults
const getPackageId = () => {
  const envPackageId = parseInt(process.env.SMARTT_PACKAGE_ID);
  if (envPackageId && envPackageId > 0) {
    return envPackageId;
  }
  // Hardcoded fallback if env not found
  console.warn(
    "[Shipping Service] SMARTT_PACKAGE_ID not found in env, using fallback: 37180",
  );
  return 37180; // Your actual PackageId
};

const getProductId = () => {
  const envProductId = parseInt(process.env.SMARTT_PRODUCT_ID);
  if (envProductId && envProductId > 0) {
    return envProductId;
  }
  // Hardcoded fallback if env not found
  console.warn(
    "[Shipping Service] SMARTT_PRODUCT_ID not found in env, using fallback: 77593",
  );
  return 77593; // Your actual ProductId
};

const getTermId = () => {
  return parseInt(process.env.SMARTT_TERM_ID) || 2; // Default: CSS Bills My Company Discounted Rates
};

const getShipmentTypeId = () => {
  return parseInt(process.env.SMARTT_SHIPMENT_TYPE_ID) || 1; // Default: Outbound
};

// Canadian provinces and US states: full name → 2-char abbreviation
const STATE_ABBREVIATIONS = {
  alberta: "AB",
  "british columbia": "BC",
  manitoba: "MB",
  "new brunswick": "NB",
  "newfoundland and labrador": "NL",
  newfoundland: "NL",
  "northwest territories": "NT",
  "nova scotia": "NS",
  nunavut: "NU",
  ontario: "ON",
  "prince edward island": "PE",
  quebec: "QC",
  saskatchewan: "SK",
  yukon: "YT",
  alabama: "AL",
  alaska: "AK",
  arizona: "AZ",
  arkansas: "AR",
  california: "CA",
  colorado: "CO",
  connecticut: "CT",
  delaware: "DE",
  florida: "FL",
  georgia: "GA",
  hawaii: "HI",
  idaho: "ID",
  illinois: "IL",
  indiana: "IN",
  iowa: "IA",
  kansas: "KS",
  kentucky: "KY",
  louisiana: "LA",
  maine: "ME",
  maryland: "MD",
  massachusetts: "MA",
  michigan: "MI",
  minnesota: "MN",
  mississippi: "MS",
  missouri: "MO",
  montana: "MT",
  nebraska: "NE",
  nevada: "NV",
  "new hampshire": "NH",
  "new jersey": "NJ",
  "new mexico": "NM",
  "new york": "NY",
  "north carolina": "NC",
  "north dakota": "ND",
  ohio: "OH",
  oklahoma: "OK",
  oregon: "OR",
  pennsylvania: "PA",
  "rhode island": "RI",
  "south carolina": "SC",
  "south dakota": "SD",
  tennessee: "TN",
  texas: "TX",
  utah: "UT",
  vermont: "VT",
  virginia: "VA",
  washington: "WA",
  "west virginia": "WV",
  wisconsin: "WI",
  wyoming: "WY",
  "district of columbia": "DC",
};

const toStateAbbreviation = (state) => {
  if (!state) return state;
  const trimmed = state.trim();
  if (trimmed.length <= 2) return trimmed.toUpperCase();
  return STATE_ABBREVIATIONS[trimmed.toLowerCase()] || trimmed;
};

// Validation functions
const validatePhone = (phone) => {
  if (!phone) return { valid: false, error: "Phone is required" };
  const cleaned = phone.replace(/\D/g, "");
  if (cleaned.length !== 10) {
    return { valid: false, error: "Phone must be exactly 10 digits" };
  }
  return { valid: true, cleaned };
};

const validatePostalCode = (postalCode) => {
  if (!postalCode) return { valid: false, error: "Postal code is required" };
  const cleaned = postalCode.replace(/\s/g, "").toUpperCase();
  if (cleaned.length < 5 || cleaned.length > 7) {
    return { valid: false, error: "Postal code must be 5-7 characters" };
  }
  return { valid: true, cleaned };
};

const validateCountryId = (countryId) => {
  const id = parseInt(countryId);
  if (!id || (id !== 1 && id !== 2)) {
    return { valid: false, error: "CountryId must be 1 (Canada) or 2 (USA)" };
  }
  return { valid: true, id };
};

const validateWeight = (weight) => {
  const w = parseFloat(weight);
  if (!w || w < 1) {
    return { valid: false, error: "Weight must be at least 1" };
  }
  return { valid: true, weight: w };
};

const validateDimensions = (width, length, height) => {
  const w = parseInt(width);
  const l = parseInt(length);
  const h = parseInt(height);
  if (!w || w < 1) return { valid: false, error: "Width must be at least 1" };
  if (!l || l < 1) return { valid: false, error: "Length must be at least 1" };
  if (!h || h < 1) return { valid: false, error: "Height must be at least 1" };
  return { valid: true, width: w, length: l, height: h };
};

const validateName = (name) => {
  if (!name || name.trim().length === 0) {
    return { valid: false, error: "Name is required" };
  }
  // Check if it's an email (common mistake)
  if (name.includes("@")) {
    return {
      valid: false,
      error: "Name must be a real name, not an email address",
    };
  }
  return { valid: true, name: name.trim() };
};

const validateEmail = (email) => {
  if (!email || email.trim().length === 0) {
    return { valid: false, error: "Email is required" };
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return { valid: false, error: "Invalid email format" };
  }
  return { valid: true, email: email.trim() };
};

/**
 * Get Shipper Info API
 * GET /api/carrierapi/GetShipperInfo
 * Returns PackageId, ProductId, and other account information
 */
const getShipperInfo = async () => {
  try {
    const { apiKey, baseUrl } = getSmartTConfig();

    const response = await axios.get(`${baseUrl}/GetShipperInfo`, {
      headers: {
        apikey: apiKey,
        "Content-Type": "application/json",
      },
      timeout: 30000,
    });

    if (response.data && response.data.Success) {
      return {
        success: true,
        data: {
          packages: response.data.Packages || [],
          products: response.data.Products || [],
          consignees: response.data.Consignees || [],
          freightCharges: response.data.FrieghtCharges || [],
          shipmentTypes: response.data.ShipmentTypes || [],
          services: response.data.Services || [],
        },
      };
    }

    return {
      success: false,
      error: response.data?.ErrorMessage || "Failed to get shipper info",
      data: null,
    };
  } catch (error) {
    console.error("GetShipperInfo API error:", error.message);
    return {
      success: false,
      error:
        error.response?.data?.ErrorMessage ||
        error.message ||
        "Failed to get shipper info",
      data: null,
    };
  }
};

/**
 * Get Shipper API (full shipper profile including "from" address)
 * Doc: GET /api/carrierApi/GetShipper (note: carrierApi with capital A)
 * Returns current shipper/from address used for outbound shipments
 */
const getShipper = async () => {
  try {
    const { apiKey, baseUrlCarrierApi } = getSmartTConfig();
    const url = `${baseUrlCarrierApi}/GetShipper`;
    const response = await axios.get(url, {
      headers: {
        apikey: apiKey,
        "Content-Type": "application/json",
      },
      timeout: 30000,
      validateStatus: () => true, // accept any status so we can read body on 4xx
    });

    const data = response.data;
    if (response.status !== 200) {
      const errMsg =
        (data && (data.Message || data.ErrorMessage)) ||
        response.statusText ||
        `HTTP ${response.status}`;
      console.error("[GetShipper] Non-200 response:", response.status, data);
      return { success: false, error: errMsg, data: null };
    }

    if (data && data.Success && data.Shipper) {
      return { success: true, data: data.Shipper };
    }

    const errMsg =
      (data && (data.ErrorMessage || data.Message)) || "Failed to get shipper";
    console.error("[GetShipper] Success false or missing Shipper:", data);
    return { success: false, error: errMsg, data: null };
  } catch (error) {
    console.error(
      "[GetShipper] Request error:",
      error.message,
      error.response?.status,
      error.response?.data,
    );
    return {
      success: false,
      error:
        error.response?.data?.ErrorMessage ??
        error.response?.data?.Message ??
        error.message ??
        "Failed to get shipper",
      data: null,
    };
  }
};

// ShipperSetting API: doc uses BOLDimensions (not BOLDimension). Int fields must be numbers.
const SHIPPER_SETTING_INT_KEYS = [
  "CityID",
  "CountryID",
  "StateID",
  "LabelPages",
  "BOLPages",
  "RateResultTypeId",
  "DefaultProductId",
  "DefaultPackageTypeId",
  "WeightDimentionType",
];
const SHIPPER_SETTING_BOOL_KEYS = [
  "IsActive",
  "IsReferenceRequired",
  "IsPORequired",
  "IsNumberedShippingLabel",
  "IsFullPageShippingLable",
  "IsNotFullPageShippingLable",
  "PrePayCharge",
  "HasBatchShipment",
  "IsAccountNumFilterOn",
  "IsAutoFocusOnAccountNo",
  "BOLWEnabled",
];
// Allowed keys per doc; use BOLDimensions only (doc sample has no BOLDimension)
const SHIPPER_SETTING_ALLOWED_KEYS = [
  "FirstName",
  "LastName",
  "ShipperName",
  "EmailID",
  "ZipCode",
  "Address1",
  "CityID",
  "CountryID",
  "StateID",
  "PrimaryPhone",
  "LabelPages",
  "BOLPages",
  "PhoneExtension",
  "SecondaryPhone",
  "SpecialInstruction",
  "AccountNo",
  "OpeningTime",
  "ClosingTime",
  "IsActive",
  "CustomsBroker",
  "ContactName",
  "RateResultTypeId",
  "IsReferenceRequired",
  "IsPORequired",
  "NotesForPickupDriver",
  "IsNumberedShippingLabel",
  "IsFullPageShippingLable",
  "IsNotFullPageShippingLable",
  "PrePayCharge",
  "BOLDimensions",
  "HasBatchShipment",
  "WeightDimentionType",
  "IsAccountNumFilterOn",
  "IsAutoFocusOnAccountNo",
  "BOLWEnabled",
  "DefaultProductId",
  "DefaultPackageTypeId",
];

const buildShipperSettingBody = (shipperData) => {
  if (!shipperData || typeof shipperData !== "object") return {};
  const raw = {};
  for (const key of SHIPPER_SETTING_ALLOWED_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(shipperData, key)) continue;
    raw[key] = shipperData[key];
  }
  // Doc has BOLDimensions; GetShipper returns BOLDimension - normalize
  if (
    raw.BOLDimensions === undefined &&
    shipperData.BOLDimension !== undefined
  ) {
    raw.BOLDimensions = shipperData.BOLDimension;
  }
  const out = {};
  for (const [key, val] of Object.entries(raw)) {
    if (SHIPPER_SETTING_INT_KEYS.includes(key)) {
      const n = parseInt(val, 10);
      if (!Number.isNaN(n)) out[key] = n;
    } else if (SHIPPER_SETTING_BOOL_KEYS.includes(key)) {
      out[key] = val === true || val === "true" || val === 1;
    } else {
      // String/date/optional: include if present; string trim
      if (val !== undefined && val !== null)
        out[key] = typeof val === "string" ? String(val).trim() : val;
      else if (val === null) out[key] = null;
    }
  }
  return out;
};

/**
 * Update Shipper (from address) via ShipperSetting API
 * Doc: POST /api/carrierApi/ShipperSetting (note: carrierApi with capital A)
 * Updates the account's shipper configuration used as "from" address
 */
const updateShipperSetting = async (shipperData) => {
  try {
    const body = buildShipperSettingBody(shipperData);
    if (Object.keys(body).length === 0) {
      return {
        success: false,
        error: "No valid shipper fields to update",
        data: null,
      };
    }
    shippingDebugLog(
      "[ShipperSetting] Sending keys (whitelisted):",
      Object.keys(body).join(", "),
    );
    const { apiKey, baseUrlCarrierApi } = getSmartTConfig();
    const url = `${baseUrlCarrierApi}/ShipperSetting`;
    const response = await axios.post(url, body, {
      headers: {
        apikey: apiKey,
        "Content-Type": "application/json",
      },
      timeout: 30000,
      validateStatus: () => true,
    });

    const data = response.data;
    if (response.status !== 200) {
      const errMsg =
        (data && (data.Message || data.ErrorMessage)) ||
        response.statusText ||
        `HTTP ${response.status}`;
      console.error(
        "[ShipperSetting] Non-200 response:",
        response.status,
        data,
      );
      return { success: false, error: errMsg, data: null };
    }

    if (data && data.Success) {
      return {
        success: true,
        data,
        message: data.Message || "Shipper updated successfully",
      };
    }

    const errMsg =
      (data && (data.ErrorMessage || data.Message)) ||
      "Failed to update shipper";
    const requestId = data && data.RequestID;
    console.error(
      "[ShipperSetting] Success false:",
      data,
      requestId ? `(RequestID: ${requestId})` : "",
    );
    return { success: false, error: errMsg, data: null, requestId };
  } catch (error) {
    console.error(
      "[ShipperSetting] Request error:",
      error.message,
      error.response?.status,
      error.response?.data,
    );
    return {
      success: false,
      error:
        error.response?.data?.ErrorMessage ??
        error.response?.data?.Message ??
        error.message ??
        "Failed to update shipper",
      data: null,
    };
  }
};

/**
 * Add or Edit Package API
 * POST /api/carrierapi/AddOrEditPackage
 * PackageId: 0 = create new, > 0 = edit existing
 */
const addOrEditPackage = async (packageData) => {
  try {
    const { apiKey, baseUrl } = getSmartTConfig();

    const response = await axios.post(
      `${baseUrl}/AddOrEditPackage`,
      packageData,
      {
        headers: {
          apikey: apiKey,
          "Content-Type": "application/json",
        },
        timeout: 30000,
      },
    );

    if (response.data && response.data.Success) {
      return {
        success: true,
        data: response.data.Package || response.data,
      };
    }

    return {
      success: false,
      error: response.data?.ErrorMessage || "Failed to add/edit package",
      data: null,
    };
  } catch (error) {
    console.error("AddOrEditPackage API error:", error.message);
    return {
      success: false,
      error:
        error.response?.data?.ErrorMessage ||
        error.message ||
        "Failed to add/edit package",
      data: null,
    };
  }
};

/**
 * Add or Edit Product API
 * POST /api/carrierapi/AddOrEditProduct
 * ProductID: 0 = create new, > 0 = edit existing
 */
const addOrEditProduct = async (productData) => {
  try {
    const { apiKey, baseUrl } = getSmartTConfig();

    shippingDebugLog(
      "[AddOrEditProduct Service] Request URL:",
      `${baseUrl}/AddOrEditProduct`,
    );
    shippingDebugLog(
      "[AddOrEditProduct Service] Request payload:",
      JSON.stringify(productData, null, 2),
    );

    const response = await axios.post(
      `${baseUrl}/AddOrEditProduct`,
      productData,
      {
        headers: {
          apikey: apiKey,
          "Content-Type": "application/json",
        },
        timeout: 30000,
      },
    );

    shippingDebugLog("[AddOrEditProduct Service] Response status:", response.status);
    shippingDebugLog(
      "[AddOrEditProduct Service] Response data:",
      JSON.stringify(response.data, null, 2),
    );

    if (response.data && response.data.Success) {
      // Handle nested response structure (Data.Product or Product or direct data)
      const productData =
        response.data.Data?.Product ||
        response.data.Data ||
        response.data.Product ||
        response.data;

      return {
        success: true,
        data: productData,
      };
    }

    const errMsg = response.data?.ErrorMessage || "Failed to add/edit product";
    console.error(
      "[AddOrEditProduct Service] API returned Success:false, ErrorMessage:",
      errMsg,
    );
    return {
      success: false,
      error: errMsg,
      data: null,
    };
  } catch (error) {
    console.error("[AddOrEditProduct Service] ========== EXCEPTION ==========");
    console.error("[AddOrEditProduct Service] Message:", error.message);
    if (error.response) {
      console.error(
        "[AddOrEditProduct Service] Response status:",
        error.response.status,
      );
      console.error(
        "[AddOrEditProduct Service] Response data:",
        JSON.stringify(error.response.data, null, 2),
      );
    }
    console.error("[AddOrEditProduct Service] =============================");
    return {
      success: false,
      error:
        error.response?.data?.ErrorMessage ||
        error.message ||
        "Failed to add/edit product",
      data: null,
    };
  }
};

/**
 * Address Autocomplete API (AUTO ADDRESS)
 * GET /api/carrierapi/AddressAutocomplete?search=123 Main
 * Used when user types and selects from suggested addresses (auto-complete).
 */
const addressAutocomplete = async (searchQuery) => {
  try {
    const { apiKey, baseUrl } = getSmartTConfig();

    const requestUrl = `${baseUrl}/AddressAutocomplete`;
    const requestParams = { search: searchQuery };

    // --- ADDRESS: AUTO (Autocomplete) ---
    shippingDebugLog(
      "[AddressAutocomplete] ========== ADDRESS AUTO (AUTOCOMPLETE) ==========",
    );
    shippingDebugLog("[AddressAutocomplete] Request URL:", requestUrl);
    shippingDebugLog(
      "[AddressAutocomplete] Request Params:",
      JSON.stringify(requestParams, null, 2),
    );
    shippingDebugLog("[AddressAutocomplete] Search Query:", searchQuery);
    shippingDebugLog(
      "[AddressAutocomplete] =================================================",
    );

    const response = await axios.get(requestUrl, {
      params: requestParams,
      headers: {
        apikey: apiKey,
        "Content-Type": "application/json",
      },
      timeout: 30000,
    });

    // --- ADDRESS AUTO response ---
    shippingDebugLog(
      "[AddressAutocomplete] ========== ADDRESS AUTO RESPONSE ==========",
    );
    shippingDebugLog("[AddressAutocomplete] Response Status:", response.status);
    shippingDebugLog(
      "[AddressAutocomplete] Response Data:",
      JSON.stringify(response.data, null, 2),
    );

    if (response.data && response.data.Success) {
      const addressData = response.data.Data || [];
      shippingDebugLog(
        "[AddressAutocomplete] Addresses Found (auto):",
        addressData.length,
      );

      if (addressData.length === 0) {
        // According to SmartT API docs: If no address matches, Data field is empty array
        // This is still a successful response (Success: true, Data: [])
        shippingDebugLog(
          "[AddressAutocomplete] No addresses found for search query (user may use manual address):",
          searchQuery,
        );
        return {
          success: true,
          data: [],
          message: "No addresses found matching your search",
        };
      }

      if (addressData.length > 0) {
        shippingDebugLog(
          "[AddressAutocomplete] First Address:",
          JSON.stringify(addressData[0], null, 2),
        );
      }

      return {
        success: true,
        data: addressData,
      };
    }

    return {
      success: false,
      error: response.data?.ErrorMessage || "Address autocomplete failed",
      data: [],
    };
  } catch (error) {
    // --- ADDRESS AUTO: error (client may retry with manual address) ---
    console.error(
      "[AddressAutocomplete] ========== ADDRESS AUTO ERROR ==========",
    );
    console.error("[AddressAutocomplete] Error Message:", error.message);
    if (error.response) {
      console.error(
        "[AddressAutocomplete] Response Status:",
        error.response.status,
      );
      console.error(
        "[AddressAutocomplete] Response Data:",
        JSON.stringify(error.response.data, null, 2),
      );
    }
    console.error(
      "[AddressAutocomplete] =======================================",
    );
    return {
      success: false,
      error:
        error.response?.data?.ErrorMessage ||
        error.message ||
        "Failed to fetch address suggestions",
      data: [],
    };
  }
};

/**
 * Get Carrier Rates API
 * POST /api/carrierapi/GetCarrierRates
 * Fetches shipping rates from carriers for the given address and shipment.
 * Validates all required fields before making the request.
 */
const getCarrierRates = async (rateRequest) => {
  try {
    const { apiKey, baseUrl } = getSmartTConfig();

    // --- CARRIER RATE: request ---
    shippingDebugLog("[GetCarrierRates] ========== CARRIER RATE REQUEST ==========");
    shippingDebugLog(
      "[GetCarrierRates] Incoming Rate Request:",
      JSON.stringify(rateRequest, null, 2),
    );
    shippingDebugLog(
      "[GetCarrierRates] ===========================================",
    );

    // Validate ShipmentCustomers
    if (
      !rateRequest.ShipmentCustomers ||
      !Array.isArray(rateRequest.ShipmentCustomers) ||
      rateRequest.ShipmentCustomers.length === 0
    ) {
      return {
        success: false,
        error: "ShipmentCustomers is required and must be a non-empty array",
        data: [],
      };
    }

    const customer = rateRequest.ShipmentCustomers[0];

    // Validate customer fields
    const nameValidation = validateName(customer.Name);
    if (!nameValidation.valid) {
      return { success: false, error: nameValidation.error, data: [] };
    }

    const emailValidation = validateEmail(customer.Email);
    if (!emailValidation.valid) {
      return { success: false, error: emailValidation.error, data: [] };
    }

    const phoneValidation = validatePhone(customer.Phone);
    if (!phoneValidation.valid) {
      return { success: false, error: phoneValidation.error, data: [] };
    }

    const postalCodeValidation = validatePostalCode(customer.PostalCode);
    if (!postalCodeValidation.valid) {
      return { success: false, error: postalCodeValidation.error, data: [] };
    }

    const countryValidation = validateCountryId(customer.countryId);
    if (!countryValidation.valid) {
      return { success: false, error: countryValidation.error, data: [] };
    }

    // Validate ShipmentItems
    if (
      !rateRequest.ShipmentItems ||
      !Array.isArray(rateRequest.ShipmentItems) ||
      rateRequest.ShipmentItems.length === 0
    ) {
      return {
        success: false,
        error: "ShipmentItems is required and must be a non-empty array",
        data: [],
      };
    }

    const item = rateRequest.ShipmentItems[0];
    const weightValidation = validateWeight(item.Weight);
    if (!weightValidation.valid) {
      return { success: false, error: weightValidation.error, data: [] };
    }

    const dimValidation = validateDimensions(
      item.Width,
      item.Length,
      item.Height,
    );
    if (!dimValidation.valid) {
      return { success: false, error: dimValidation.error, data: [] };
    }

    // Always use PackageId and ProductId from environment variables (account-specific)
    // Frontend should not send these - they are account configuration
    const packageId = getPackageId();
    const productId = getProductId();

    // Log for debugging (can be removed in production)
    shippingDebugLog(
      `[GetCarrierRates] Using PackageId: ${packageId}, ProductId: ${productId} from environment`,
    );

    // Prepare validated customer data
    // Handle CityId/StateId = 0 case (use City/State as fallback)
    const cityId =
      customer.CityId && customer.CityId !== 0 ? customer.CityId : 0;
    const stateId =
      customer.StateId && customer.StateId !== 0 ? customer.StateId : 0;
    const city = customer.City
      ? customer.City.toUpperCase()
      : customer.CityName
        ? customer.CityName.toUpperCase()
        : null;
    const state = toStateAbbreviation(customer.State || customer.StateName);

    const validatedCustomer = {
      CustomerId: customer.CustomerId || 0,
      Name: nameValidation.name,
      Address: customer.Address,
      CityId: cityId,
      StateId: stateId,
      countryId: countryValidation.id,
      PostalCode: postalCodeValidation.cleaned,
      Email: emailValidation.email,
      Phone: phoneValidation.cleaned,
      IsShipFrom: customer.IsShipFrom || false,
      IsBillTo: customer.IsBillTo || false,
    };

    // Add City and State only if CityId/StateId are 0 (required by API)
    if (cityId === 0 && city) {
      validatedCustomer.City = city;
    }
    if (stateId === 0 && state) {
      validatedCustomer.State = state;
    }

    const bConfig = await getBoxConfig();
    let finalWeight = weightValidation.weight;
    if (item.Quantity) {
      const expectedWeight = getExpectedWeightFromCaseQuantity(
        item.Quantity,
        bConfig.weightPerCase,
      );
      if (weightValidation.weight > expectedWeight * 2) {
        shippingDebugLog(
          `[GetCarrierRates] Weight ${weightValidation.weight} seems too high for ${item.Quantity} case(s). Using expected weight: ${expectedWeight}`,
        );
        finalWeight = expectedWeight;
      }
    }

    // Prepare validated item data - ALWAYS include PackageId and ProductId
    const validatedItem = {
      Quantity: item.Quantity,
      Width: dimValidation.width,
      Length: dimValidation.length,
      Height: dimValidation.height,
      Weight: finalWeight,
      PackageId: packageId, // Always from env (37180)
      ProductId: productId, // Always from env (77593)
      IsStackable: item.IsStackable !== undefined ? item.IsStackable : true,
      IsDangerous: item.IsDangerous || false,
      ShipmentContainsDGItems: item.ShipmentContainsDGItems || [],
    };

    // Double-check PackageId and ProductId are present
    if (!validatedItem.PackageId || !validatedItem.ProductId) {
      console.error(
        "[GetCarrierRates] CRITICAL: PackageId or ProductId missing!",
        validatedItem,
      );
      validatedItem.PackageId = packageId;
      validatedItem.ProductId = productId;
    }

    // Build request body with all required fields - ALWAYS include everything
    const requestBody = {
      IsImperial: false,
      ShipmentTypeId: getShipmentTypeId(),
      TermId: getTermId(),
      IsAllServices: false,
      ShipmentCustomers: [validatedCustomer],
      ShipmentItems: [validatedItem], // This MUST include PackageId and ProductId
      DeclaredValue: 0,
      Fragile: false,
      SaturdayDelivery: false,
      NoSignatureRequired: false,
      ResidentialSignature: false,
      SpecialHandling: false,
      IsReturnShipment: false,
      DropOff: false,
    };

    // Verify PackageId and ProductId are in the request
    if (
      !requestBody.ShipmentItems[0].PackageId ||
      !requestBody.ShipmentItems[0].ProductId
    ) {
      console.error(
        "[GetCarrierRates] ERROR: PackageId or ProductId missing in final request!",
      );
      requestBody.ShipmentItems[0].PackageId = packageId;
      requestBody.ShipmentItems[0].ProductId = productId;
    }

    // --- CARRIER RATE: SmartT API call ---
    shippingDebugLog(
      "[GetCarrierRates] ========== CARRIER RATE (SmartT API) ==========",
    );
    shippingDebugLog("[GetCarrierRates] Request URL:", `${baseUrl}/GetCarrierRates`);
    shippingDebugLog(
      "[GetCarrierRates] Final Request Body:",
      JSON.stringify(requestBody, null, 2),
    );
    shippingDebugLog("[GetCarrierRates] PackageId:", packageId);
    shippingDebugLog("[GetCarrierRates] ProductId:", productId);
    shippingDebugLog(
      "[GetCarrierRates] ==============================================",
    );

    const response = await axios.post(
      `${baseUrl}/GetCarrierRates`,
      requestBody,
      {
        headers: {
          apikey: apiKey,
          "Content-Type": "application/json",
        },
        timeout: 30000,
      },
    );

    // --- CARRIER RATE: response ---
    shippingDebugLog(
      "[GetCarrierRates] ========== CARRIER RATE RESPONSE ==========",
    );
    shippingDebugLog("[GetCarrierRates] Response Status:", response.status);
    shippingDebugLog(
      "[GetCarrierRates] Full Response Data:",
      JSON.stringify(response.data, null, 2),
    );
    shippingDebugLog(
      "[GetCarrierRates] Response Keys:",
      Object.keys(response.data || {}),
    );
    shippingDebugLog("[GetCarrierRates] Success Flag:", response.data?.Success);
    shippingDebugLog(
      "[GetCarrierRates] Has Carriers Array?",
      !!response.data?.Carriers,
    );
    shippingDebugLog(
      "[GetCarrierRates] Has Response Array?",
      !!response.data?.Response,
    );
    if (response.data?.Carriers) {
      shippingDebugLog(
        "[GetCarrierRates] Carrier options count:",
        response.data.Carriers.length,
      );
    }
    if (response.data?.Response) {
      shippingDebugLog(
        "[GetCarrierRates] Response count:",
        response.data.Response.length,
      );
    }
    if (response.data?.ErrorMessage) {
      console.error(
        "[GetCarrierRates] Error Message:",
        response.data.ErrorMessage,
      );
    }
    shippingDebugLog("[GetCarrierRates] ==========================================");

    if (response.data && response.data.Success) {
      // SmartT API returns "Carriers" array, not "Response"
      const carrierRates =
        response.data.Carriers || response.data.Response || [];
      shippingDebugLog(
        "[GetCarrierRates] ========== CARRIER RATE SUCCESS ==========",
      );
      shippingDebugLog(
        "[GetCarrierRates] Found",
        carrierRates.length,
        "carrier rate option(s)",
      );

      // Log each carrier option for debugging
      if (carrierRates.length > 0) {
        shippingDebugLog("[GetCarrierRates] Carrier Options:");
        carrierRates.forEach((carrier, index) => {
          shippingDebugLog(
            `  [${index + 1}] ${carrier.CarrierName} - ${carrier.ServiceName}: $${carrier.Price} ${carrier.Currency || "CAD"} (${carrier.TransitDays} days)`,
          );
        });
      } else {
        console.warn(
          "[GetCarrierRates] No carrier options returned (empty array)",
        );
      }
      shippingDebugLog("[GetCarrierRates] ============================");

      return {
        success: true,
        data: carrierRates,
      };
    }

    console.error("[GetCarrierRates] ========== API ERROR ==========");
    console.error(
      "[GetCarrierRates] API returned error:",
      response.data?.ErrorMessage || "Unknown error",
    );
    console.error(
      "[GetCarrierRates] Full Error Response:",
      JSON.stringify(response.data, null, 2),
    );
    console.error("[GetCarrierRates] ===============================");
    return {
      success: false,
      error: response.data?.ErrorMessage || "Failed to get carrier rates",
      data: [],
    };
  } catch (error) {
    console.error("[GetCarrierRates] ========== EXCEPTION ==========");
    console.error("[GetCarrierRates] Error Message:", error.message);
    console.error("[GetCarrierRates] Error Name:", error.name);
    if (error.response) {
      console.error(
        "[GetCarrierRates] Response Status:",
        error.response.status,
      );
      console.error(
        "[GetCarrierRates] Response Data:",
        JSON.stringify(error.response.data, null, 2),
      );
    }
    if (error.request) {
      console.error("[GetCarrierRates] Request made but no response received");
    }
    console.error("[GetCarrierRates] ==============================");
    return {
      success: false,
      error:
        error.response?.data?.ErrorMessage ||
        error.message ||
        "Failed to get carrier rates",
      data: [],
    };
  }
};

/**
 * Create Dispatch API
 * POST /api/carrierapi/CreateDispatch
 * Validates all required fields before making the request
 */
const createDispatch = async (dispatchRequest) => {
  try {
    const { apiKey, baseUrl } = getSmartTConfig();

    // Validate ShipmentCustomers
    if (
      !dispatchRequest.ShipmentCustomers ||
      !Array.isArray(dispatchRequest.ShipmentCustomers) ||
      dispatchRequest.ShipmentCustomers.length === 0
    ) {
      return {
        success: false,
        error: "ShipmentCustomers is required and must be a non-empty array",
        data: null,
      };
    }

    const customer = dispatchRequest.ShipmentCustomers[0];

    // Log customer data for debugging
    shippingDebugLog("[CreateDispatch] Validating customer data:", {
      Name: customer.Name,
      Email: customer.Email,
      Phone: customer.Phone,
      Address: customer.Address,
      PostalCode: customer.PostalCode,
      CityId: customer.CityId,
      StateId: customer.StateId,
      countryId: customer.countryId,
    });

    // Validate customer fields
    const nameValidation = validateName(customer.Name);
    if (!nameValidation.valid) {
      console.error(
        "[CreateDispatch] Name validation failed:",
        nameValidation.error,
      );
      return { success: false, error: nameValidation.error, data: null };
    }

    const emailValidation = validateEmail(customer.Email);
    if (!emailValidation.valid) {
      console.error(
        "[CreateDispatch] Email validation failed:",
        emailValidation.error,
      );
      return { success: false, error: emailValidation.error, data: null };
    }

    const phoneValidation = validatePhone(customer.Phone);
    if (!phoneValidation.valid) {
      console.error(
        "[CreateDispatch] Phone validation failed:",
        phoneValidation.error,
      );
      return { success: false, error: phoneValidation.error, data: null };
    }

    const postalCodeValidation = validatePostalCode(customer.PostalCode);
    if (!postalCodeValidation.valid) {
      return { success: false, error: postalCodeValidation.error, data: null };
    }

    const countryValidation = validateCountryId(customer.countryId);
    if (!countryValidation.valid) {
      return { success: false, error: countryValidation.error, data: null };
    }

    // Validate ShipmentItems
    if (
      !dispatchRequest.ShipmentItems ||
      !Array.isArray(dispatchRequest.ShipmentItems) ||
      dispatchRequest.ShipmentItems.length === 0
    ) {
      return {
        success: false,
        error: "ShipmentItems is required and must be a non-empty array",
        data: null,
      };
    }

    const item = dispatchRequest.ShipmentItems[0];
    const weightValidation = validateWeight(item.Weight);
    if (!weightValidation.valid) {
      return { success: false, error: weightValidation.error, data: null };
    }

    const dimValidation = validateDimensions(
      item.Width,
      item.Length,
      item.Height,
    );
    if (!dimValidation.valid) {
      return { success: false, error: dimValidation.error, data: null };
    }

    // Validate SelectedCarrier
    if (!dispatchRequest.SelectedCarrier) {
      return {
        success: false,
        error: "SelectedCarrier is required",
        data: null,
      };
    }

    // Always use PackageId and ProductId from environment variables (account-specific)
    // Frontend should not send these - they are account configuration
    const packageId = getPackageId();
    const productId = getProductId();

    // Log for debugging (can be removed in production)
    shippingDebugLog(
      `[CreateDispatch] Using PackageId: ${packageId}, ProductId: ${productId} from environment`,
    );

    // Always schedule for next business day to avoid pickup cutoff issues
    const getNextBusinessDay = () => {
      const date = new Date();
      date.setDate(date.getDate() + 1); // start with tomorrow
      const day = date.getDay();
      if (day === 6) date.setDate(date.getDate() + 2); // Saturday -> Monday
      if (day === 0) date.setDate(date.getDate() + 1); // Sunday -> Monday
      return date.toISOString().split("T")[0];
    };

    const isTodayOrPast = (dateStr) => {
      if (!dateStr) return true;
      const today = new Date().toISOString().split("T")[0];
      const date = dateStr.split(" ")[0]; // handle "2026-03-20 09:00:00.000"
      return date <= today;
    };

    // Use next business day if no date provided OR if provided date is today/past
    const nextDay = getNextBusinessDay();
    const rawDate = dispatchRequest.ShipmentDate;
    const scheduledDate =
      !rawDate || isTodayOrPast(rawDate) ? nextDay : rawDate.split(" ")[0];

    const shipmentDate = `${scheduledDate} 09:00:00.000`;
    const shipmentTime = `${scheduledDate} 14:00:00.000`;

    shippingDebugLog(
      `[CreateDispatch] Scheduled date: ${scheduledDate} (requested: ${rawDate || "none"})`,
    );

    // Prepare validated customer data
    // Handle CityId/StateId = 0 case (use City/State as fallback)
    const cityId =
      customer.CityId && customer.CityId !== 0 ? customer.CityId : 0;
    const stateId =
      customer.StateId && customer.StateId !== 0 ? customer.StateId : 0;
    const city = customer.City
      ? customer.City.toUpperCase()
      : customer.CityName
        ? customer.CityName.toUpperCase()
        : null;
    const state = toStateAbbreviation(customer.State || customer.StateName);

    const validatedCustomer = {
      CustomerId: customer.CustomerId || 0,
      Name: nameValidation.name,
      Address: customer.Address,
      CityId: cityId,
      StateId: stateId,
      countryId: countryValidation.id,
      PostalCode: postalCodeValidation.cleaned,
      Email: emailValidation.email,
      Phone: phoneValidation.cleaned,
      IsShipFrom: customer.IsShipFrom || false,
      IsBillTo: customer.IsBillTo || false,
    };

    // Add City and State only if CityId/StateId are 0 (required by API)
    if (cityId === 0 && city) {
      validatedCustomer.City = city;
    }
    if (stateId === 0 && state) {
      validatedCustomer.State = state;
    }

    const bConfig = await getBoxConfig();
    let finalWeight = weightValidation.weight;
    if (item.Quantity) {
      const expectedWeight = getExpectedWeightFromCaseQuantity(
        item.Quantity,
        bConfig.weightPerCase,
      );
      if (weightValidation.weight > expectedWeight * 2) {
        shippingDebugLog(
          `[CreateDispatch] Weight ${weightValidation.weight} seems too high for ${item.Quantity} case(s). Using expected weight: ${expectedWeight}`,
        );
        finalWeight = expectedWeight;
      }
    }

    const validatedItem = {
      Quantity: item.Quantity,
      Width: dimValidation.width,
      Length: dimValidation.length,
      Height: dimValidation.height,
      Weight: finalWeight,
      PackageId: packageId,
      ProductId: productId,
      IsStackable: item.IsStackable !== undefined ? item.IsStackable : true,
      IsDangerous: item.IsDangerous || false,
      ShipmentContainsDGItems: item.ShipmentContainsDGItems || [],
    };

    const requestBody = {
      IsImperial: false,
      ShipmentTypeId: getShipmentTypeId(),
      TermId: getTermId(),
      IsAllServices: false,
      ShipmentDate: shipmentDate,
      ShipmentTime: shipmentTime,
      PONumber: dispatchRequest.PONumber || "",
      ReferenceNumber: dispatchRequest.ReferenceNumber || "",
      IsNotify:
        dispatchRequest.IsNotify !== undefined
          ? dispatchRequest.IsNotify
          : true,
      ShipmentCustomers: [validatedCustomer],
      ShipmentItems: [validatedItem],
      SelectedCarrier: dispatchRequest.SelectedCarrier,
      DeclaredValue: dispatchRequest.DeclaredValue || 0,
      Fragile:
        dispatchRequest.Fragile !== undefined ? dispatchRequest.Fragile : true,
      SaturdayDelivery: dispatchRequest.SaturdayDelivery || false,
      NoSignatureRequired: dispatchRequest.NoSignatureRequired || false,
      ResidentialSignature: dispatchRequest.ResidentialSignature || false,
      SpecialHandling: dispatchRequest.SpecialHandling || false,
      IsReturnShipment: dispatchRequest.IsReturnShipment || false,
      DropOff: dispatchRequest.DropOff || false,
    };

    // If ShipmentId is provided (from SaveShipment), include it to reference the saved quote
    if (dispatchRequest.ShipmentId) {
      requestBody.ShipmentId = dispatchRequest.ShipmentId;
      shippingDebugLog(
        "[CreateDispatch] Using ShipmentId from SaveShipment:",
        dispatchRequest.ShipmentId,
      );
    }

    // Log the complete request body before sending
    shippingDebugLog("[CreateDispatch] ========== REQUEST ==========");
    shippingDebugLog("[CreateDispatch] Request URL:", `${baseUrl}/CreateDispatch`);
    shippingDebugLog(
      "[CreateDispatch] Request Body:",
      JSON.stringify(requestBody, null, 2),
    );
    shippingDebugLog("[CreateDispatch] =============================");

    const response = await axios.post(
      `${baseUrl}/CreateDispatch`,
      requestBody,
      {
        headers: {
          apikey: apiKey,
          "Content-Type": "application/json",
        },
        timeout: 30000,
      },
    );

    // Log the complete API response
    shippingDebugLog("[CreateDispatch] ========== RESPONSE ==========");
    shippingDebugLog("[CreateDispatch] Response Status:", response.status);
    shippingDebugLog(
      "[CreateDispatch] Response Data:",
      JSON.stringify(response.data, null, 2),
    );
    shippingDebugLog("[CreateDispatch] =============================");

    if (response.data && response.data.Success) {
      const shipmentResponse = response.data.ShipmentResponse || {};
      shippingDebugLog("[CreateDispatch] Success! Shipment created:", {
        ShipmentId: shipmentResponse.ShipmentId,
        TrackingNumber: shipmentResponse.TrackingNumber,
        Carrier: shipmentResponse.CarrierName,
        TrackingUrl: shipmentResponse.TrackingUrl,
        BolPath: shipmentResponse.BolPath ? "Available" : "Not available",
      });
      return {
        success: true,
        data: shipmentResponse,
      };
    }

    console.error(
      "[CreateDispatch] API returned error:",
      response.data?.ErrorMessage || "Unknown error",
    );
    return {
      success: false,
      error: response.data?.ErrorMessage || "Failed to create dispatch",
      data: null,
    };
  } catch (error) {
    console.error("CreateDispatch API error:", error.message);
    if (error.response?.data) {
      console.error(
        "[CreateDispatch] Error response:",
        JSON.stringify(error.response.data, null, 2),
      );
    }
    return {
      success: false,
      error:
        error.response?.data?.ErrorMessage ||
        error.message ||
        "Failed to create dispatch",
      data: null,
    };
  }
};

/**
 * Get Cities API
 * GET /api/carrierapi/GetCities?search=Calgary
 * Fallback when address autocomplete fails
 */
const getCities = async (searchQuery = "") => {
  try {
    const { apiKey, baseUrl } = getSmartTConfig();

    const requestUrl = `${baseUrl}/GetCities`;
    const params = searchQuery ? { search: searchQuery } : {};

    shippingDebugLog("[GetCities] ========== REQUEST ==========");
    shippingDebugLog("[GetCities] Request URL:", requestUrl);
    shippingDebugLog("[GetCities] Search Query:", searchQuery);
    shippingDebugLog("[GetCities] =============================");

    const response = await axios.get(requestUrl, {
      params,
      headers: {
        apikey: apiKey,
        "Content-Type": "application/json",
      },
      timeout: 30000,
    });

    shippingDebugLog("[GetCities] ========== RESPONSE ==========");
    shippingDebugLog("[GetCities] Response Status:", response.status);
    shippingDebugLog(
      "[GetCities] Response Data:",
      JSON.stringify(response.data, null, 2),
    );

    if (response.data && response.data.Success) {
      const cities = response.data.Cities || response.data.States || []; // Note: API doc shows "States" but should be "Cities"
      shippingDebugLog("[GetCities] Found", cities.length, "cities");
      shippingDebugLog("[GetCities] =============================");
      return {
        success: true,
        data: cities,
      };
    }

    console.error(
      "[GetCities] API returned error:",
      response.data?.ErrorMessage || "Unknown error",
    );
    shippingDebugLog("[GetCities] =============================");
    return {
      success: false,
      error: response.data?.ErrorMessage || "Failed to get cities",
      data: [],
    };
  } catch (error) {
    console.error("[GetCities] ========== ERROR ==========");
    console.error("[GetCities] Error Message:", error.message);
    if (error.response) {
      console.error("[GetCities] Response Status:", error.response.status);
      console.error(
        "[GetCities] Response Data:",
        JSON.stringify(error.response.data, null, 2),
      );
    }
    console.error("[GetCities] =========================");
    return {
      success: false,
      error:
        error.response?.data?.ErrorMessage ||
        error.message ||
        "Failed to get cities",
      data: [],
    };
  }
};

/**
 * Get States API
 * GET /api/carrierapi/GetStates?search=Alberta
 * Fallback when address autocomplete fails
 */
const getStates = async (searchQuery = "") => {
  try {
    const { apiKey, baseUrl } = getSmartTConfig();

    const requestUrl = `${baseUrl}/GetStates`;
    const params = searchQuery ? { search: searchQuery } : {};

    shippingDebugLog("[GetStates] ========== REQUEST ==========");
    shippingDebugLog("[GetStates] Request URL:", requestUrl);
    shippingDebugLog("[GetStates] Search Query:", searchQuery);
    shippingDebugLog("[GetStates] =============================");

    const response = await axios.get(requestUrl, {
      params,
      headers: {
        apikey: apiKey,
        "Content-Type": "application/json",
      },
      timeout: 30000,
    });

    shippingDebugLog("[GetStates] ========== RESPONSE ==========");
    shippingDebugLog("[GetStates] Response Status:", response.status);
    shippingDebugLog(
      "[GetStates] Response Data:",
      JSON.stringify(response.data, null, 2),
    );

    if (response.data && response.data.Success) {
      const states = response.data.States || [];
      shippingDebugLog("[GetStates] Found", states.length, "states");
      shippingDebugLog("[GetStates] =============================");
      return {
        success: true,
        data: states,
      };
    }

    console.error(
      "[GetStates] API returned error:",
      response.data?.ErrorMessage || "Unknown error",
    );
    shippingDebugLog("[GetStates] =============================");
    return {
      success: false,
      error: response.data?.ErrorMessage || "Failed to get states",
      data: [],
    };
  } catch (error) {
    console.error("[GetStates] ========== ERROR ==========");
    console.error("[GetStates] Error Message:", error.message);
    if (error.response) {
      console.error("[GetStates] Response Status:", error.response.status);
      console.error(
        "[GetStates] Response Data:",
        JSON.stringify(error.response.data, null, 2),
      );
    }
    console.error("[GetStates] =========================");
    return {
      success: false,
      error:
        error.response?.data?.ErrorMessage ||
        error.message ||
        "Failed to get states",
      data: [],
    };
  }
};

/**
 * Get Countries API
 * GET /api/carrierapi/GetCountries
 * Fallback when address autocomplete fails
 */
const getCountries = async () => {
  try {
    const { apiKey, baseUrl } = getSmartTConfig();

    const requestUrl = `${baseUrl}/GetCountries`;

    shippingDebugLog("[GetCountries] ========== REQUEST ==========");
    shippingDebugLog("[GetCountries] Request URL:", requestUrl);
    shippingDebugLog("[GetCountries] =============================");

    const response = await axios.get(requestUrl, {
      headers: {
        apikey: apiKey,
        "Content-Type": "application/json",
      },
      timeout: 30000,
    });

    shippingDebugLog("[GetCountries] ========== RESPONSE ==========");
    shippingDebugLog("[GetCountries] Response Status:", response.status);
    shippingDebugLog(
      "[GetCountries] Response Data:",
      JSON.stringify(response.data, null, 2),
    );

    if (response.data && response.data.Success) {
      const countries = response.data.Countries || [];
      shippingDebugLog("[GetCountries] Found", countries.length, "countries");
      shippingDebugLog("[GetCountries] =============================");
      return {
        success: true,
        data: countries,
      };
    }

    console.error(
      "[GetCountries] API returned error:",
      response.data?.ErrorMessage || "Unknown error",
    );
    shippingDebugLog("[GetCountries] =============================");
    return {
      success: false,
      error: response.data?.ErrorMessage || "Failed to get countries",
      data: [],
    };
  } catch (error) {
    console.error("[GetCountries] ========== ERROR ==========");
    console.error("[GetCountries] Error Message:", error.message);
    if (error.response) {
      console.error("[GetCountries] Response Status:", error.response.status);
      console.error(
        "[GetCountries] Response Data:",
        JSON.stringify(error.response.data, null, 2),
      );
    }
    console.error("[GetCountries] =========================");
    return {
      success: false,
      error:
        error.response?.data?.ErrorMessage ||
        error.message ||
        "Failed to get countries",
      data: [],
    };
  }
};

/**
 * Get Tracking URL API
 * GET /api/carrierapi/GetTrackingUrl?shipmentId=###
 */
const getTrackingUrl = async (shipmentId) => {
  try {
    const { apiKey, baseUrl } = getSmartTConfig();

    const response = await axios.get(`${baseUrl}/GetTrackingUrl`, {
      params: { shipmentId },
      headers: {
        apikey: apiKey,
        "Content-Type": "application/json",
      },
      timeout: 30000,
    });

    if (response.data && response.data.Success) {
      return {
        success: true,
        data: response.data.Data || {},
      };
    }

    return {
      success: false,
      error: response.data?.ErrorMessage || "Failed to get tracking URL",
      data: null,
    };
  } catch (error) {
    console.error("GetTrackingUrl API error:", error.message);
    return {
      success: false,
      error:
        error.response?.data?.ErrorMessage ||
        error.message ||
        "Failed to get tracking URL",
      data: null,
    };
  }
};

/**
 * Save Shipment API
 * POST /api/carrierapi/SaveShipment
 * Saves a quote/locks the rate after user selects a carrier
 * Returns ShipmentId which is used later in CreateDispatch
 */
const saveShipment = async (saveRequest) => {
  try {
    const { apiKey, baseUrl } = getSmartTConfig();

    // Validate required fields
    if (
      !saveRequest.ShipmentCustomers ||
      !Array.isArray(saveRequest.ShipmentCustomers) ||
      saveRequest.ShipmentCustomers.length === 0
    ) {
      return {
        success: false,
        error: "ShipmentCustomers is required and must be a non-empty array",
        data: null,
      };
    }

    if (
      !saveRequest.ShipmentItems ||
      !Array.isArray(saveRequest.ShipmentItems) ||
      saveRequest.ShipmentItems.length === 0
    ) {
      return {
        success: false,
        error: "ShipmentItems is required and must be a non-empty array",
        data: null,
      };
    }

    if (!saveRequest.SelectedCarrier) {
      return {
        success: false,
        error: "SelectedCarrier is required",
        data: null,
      };
    }

    const customer = saveRequest.ShipmentCustomers[0];

    // Validate customer fields
    const nameValidation = validateName(customer.Name);
    if (!nameValidation.valid) {
      return { success: false, error: nameValidation.error, data: null };
    }

    const emailValidation = validateEmail(customer.Email);
    if (!emailValidation.valid) {
      return { success: false, error: emailValidation.error, data: null };
    }

    const phoneValidation = validatePhone(customer.Phone);
    if (!phoneValidation.valid) {
      return { success: false, error: phoneValidation.error, data: null };
    }

    const postalCodeValidation = validatePostalCode(
      customer.PostalCode || customer.postalcode,
    );
    if (!postalCodeValidation.valid) {
      return { success: false, error: postalCodeValidation.error, data: null };
    }

    const countryValidation = validateCountryId(
      customer.countryId || customer.CountryId,
    );
    if (!countryValidation.valid) {
      return { success: false, error: countryValidation.error, data: null };
    }

    // Validate ShipmentItems
    const item = saveRequest.ShipmentItems[0];
    const weightValidation = validateWeight(item.Weight);
    if (!weightValidation.valid) {
      return { success: false, error: weightValidation.error, data: null };
    }

    const dimValidation = validateDimensions(
      item.Width,
      item.Length,
      item.Height,
    );
    if (!dimValidation.valid) {
      return { success: false, error: dimValidation.error, data: null };
    }

    // Always use PackageId and ProductId from environment variables
    const packageId = getPackageId();
    const productId = getProductId();
    shippingDebugLog(
      `[SaveShipment] Using PackageId: ${packageId}, ProductId: ${productId} from environment`,
    );

    // Prepare validated customer data
    const cityId =
      customer.CityId && customer.CityId !== 0 ? customer.CityId : 0;
    const stateId =
      customer.StateId && customer.StateId !== 0 ? customer.StateId : 0;
    const city = customer.City
      ? customer.City.toUpperCase()
      : customer.CityName
        ? customer.CityName.toUpperCase()
        : null;
    const state = toStateAbbreviation(customer.State || customer.StateName);

    const validatedCustomer = {
      CustomerId: customer.CustomerId || 0,
      Name: nameValidation.name,
      Address: customer.Address,
      CityId: cityId,
      StateId: stateId,
      countryId: countryValidation.id,
      PostalCode: postalCodeValidation.cleaned,
      Email: emailValidation.email,
      Phone: phoneValidation.cleaned,
      IsShipFrom:
        customer.IsShipFrom !== undefined ? customer.IsShipFrom : false,
      IsBillTo: customer.IsBillTo !== undefined ? customer.IsBillTo : false,
    };

    // Add City and State only if CityId/StateId are 0
    if (cityId === 0 && city) {
      validatedCustomer.City = city;
    }
    if (stateId === 0 && state) {
      validatedCustomer.State = state;
    }

    // Prepare validated item data
    const validatedItem = {
      Quantity: item.Quantity,
      Width: dimValidation.width,
      Length: dimValidation.length,
      Height: dimValidation.height,
      Weight: weightValidation.weight,
      PackageId: packageId,
      ProductId: productId,
      IsStackable: item.IsStackable !== undefined ? item.IsStackable : true,
      IsDangerous: item.IsDangerous || false,
      ShipmentContainsDGItems: item.ShipmentContainsDGItems || [],
    };

    // Build request body
    const now = new Date();
    const shipmentDate =
      saveRequest.ShipmentDate ||
      now.toISOString().split("T")[0] + " 09:00:00.000";
    const shipmentTime =
      saveRequest.ShipmentTime ||
      now.toISOString().split("T")[0] + " 14:00:00.000";

    const requestBody = {
      IsImperial:
        saveRequest.IsImperial !== undefined ? saveRequest.IsImperial : false,
      ShipmentTypeId: saveRequest.ShipmentTypeId || getShipmentTypeId(),
      TermId: saveRequest.TermId || getTermId(),
      ShipmentDate: shipmentDate,
      ShipmentTime: shipmentTime,
      PONumber: saveRequest.PONumber || saveRequest.PO || "",
      ReferenceNumber: saveRequest.ReferenceNumber || "",
      ShipmentCustomers: [validatedCustomer],
      ShipmentItems: [validatedItem],
      SelectedCarrier: saveRequest.SelectedCarrier,
      IsAllServices:
        saveRequest.IsAllServices !== undefined
          ? saveRequest.IsAllServices
          : false,
      ResidentialSignature:
        saveRequest.ResidentialSignature !== undefined
          ? saveRequest.ResidentialSignature
          : false,
      SpecialHandling:
        saveRequest.SpecialHandling !== undefined
          ? saveRequest.SpecialHandling
          : false,
      IsReturnShipment:
        saveRequest.IsReturnShipment !== undefined
          ? saveRequest.IsReturnShipment
          : false,
      DropOff: saveRequest.DropOff !== undefined ? saveRequest.DropOff : false,
      Services: saveRequest.Services || [],
      Attachments: saveRequest.Attachments || [],
    };

    // Log the complete request body before sending
    shippingDebugLog("[SaveShipment] ========== REQUEST ==========");
    shippingDebugLog("[SaveShipment] Request URL:", `${baseUrl}/SaveShipment`);
    shippingDebugLog(
      "[SaveShipment] Request Body:",
      JSON.stringify(requestBody, null, 2),
    );
    shippingDebugLog("[SaveShipment] =============================");

    const response = await axios.post(`${baseUrl}/SaveShipment`, requestBody, {
      headers: {
        apikey: apiKey,
        "Content-Type": "application/json",
      },
      timeout: 30000,
    });

    // Log the complete API response
    shippingDebugLog("[SaveShipment] ========== RESPONSE ==========");
    shippingDebugLog("[SaveShipment] Response Status:", response.status);
    shippingDebugLog(
      "[SaveShipment] Full Response Data:",
      JSON.stringify(response.data, null, 2),
    );
    shippingDebugLog("[SaveShipment] =============================");

    if (response.data && response.data.Success) {
      const shipmentResponse = response.data.ShipmentResponse || {};
      shippingDebugLog("[SaveShipment] Success! Shipment saved:", {
        ShipmentId: shipmentResponse.ShipmentId,
        AccountId: shipmentResponse.AccountId,
        ShipperName: shipmentResponse.ShipperName,
        Quantity: shipmentResponse.Quantity,
        ShipmentWeight: shipmentResponse.ShipmentWeight,
      });
      return {
        success: true,
        data: shipmentResponse,
      };
    }

    console.error(
      "[SaveShipment] API returned error:",
      response.data?.Message || response.data?.ErrorMessage || "Unknown error",
    );
    return {
      success: false,
      error:
        response.data?.Message ||
        response.data?.ErrorMessage ||
        "Failed to save shipment",
      data: null,
    };
  } catch (error) {
    console.error("[SaveShipment] ========== EXCEPTION ==========");
    console.error("[SaveShipment] Error Message:", error.message);
    console.error("[SaveShipment] Error Name:", error.name);
    if (error.response) {
      console.error("[SaveShipment] Response Status:", error.response.status);
      console.error(
        "[SaveShipment] Response Data:",
        JSON.stringify(error.response.data, null, 2),
      );
    }
    console.error("[SaveShipment] ==============================");
    return {
      success: false,
      error:
        error.response?.data?.Message ||
        error.response?.data?.ErrorMessage ||
        error.message ||
        "Failed to save shipment",
      data: null,
    };
  }
};

/**
 * MANUAL ADDRESS: Get location IDs (CityId, StateId, CountryId) with fallback
 * Used when user enters address manually (not from autocomplete).
 * First tries address autocomplete if address+postalCode present, then falls back to GetCities, GetStates, GetCountries.
 */
const getLocationIds = async (addressData) => {
  const { city, state, country, address, postalCode } = addressData;

  shippingDebugLog(
    "[GetLocationIds] ========== MANUAL ADDRESS — GET LOCATION IDs ==========",
  );
  shippingDebugLog("[GetLocationIds] Address Data:", {
    city,
    state,
    country,
    address,
    postalCode,
  });

  // Try address autocomplete first if we have address and postal code
  if (address && postalCode) {
    const searchQuery = `${address} ${postalCode}`.trim();
    shippingDebugLog(
      "[GetLocationIds] Trying address autocomplete with:",
      searchQuery,
    );

    const autocompleteResult = await addressAutocomplete(searchQuery);
    if (
      autocompleteResult.success &&
      autocompleteResult.data &&
      autocompleteResult.data.length > 0
    ) {
      const firstMatch = autocompleteResult.data[0];
      shippingDebugLog("[GetLocationIds] ✅ Address autocomplete success:", {
        CityId: firstMatch.CityId,
        StateId: firstMatch.StateId,
        CountryId: firstMatch.CountryId,
      });
      return {
        success: true,
        CityId: firstMatch.CityId,
        StateId: firstMatch.StateId,
        CountryId: firstMatch.CountryId,
        source: "autocomplete",
      };
    }
    shippingDebugLog(
      "[GetLocationIds] ⚠️ Address autocomplete failed or returned empty, using fallback",
    );
  }

  // Fallback: Use GetCities, GetStates, GetCountries
  shippingDebugLog(
    "[GetLocationIds] Using fallback APIs (GetCities, GetStates, GetCountries)",
  );

  let cityId = 0;
  let stateId = 0;
  let countryId = 0;

  // Get Country ID
  if (country) {
    const countriesResult = await getCountries();
    if (countriesResult.success && countriesResult.data) {
      const countryMatch = countriesResult.data.find(
        (c) =>
          c.CountryName?.toLowerCase() === country.toLowerCase() ||
          c.CountryName?.toLowerCase().includes(country.toLowerCase()) ||
          country.toLowerCase().includes(c.CountryName?.toLowerCase()),
      );
      if (countryMatch) {
        countryId = countryMatch.CountryId;
        shippingDebugLog(
          "[GetLocationIds] ✅ Found Country:",
          countryMatch.CountryName,
          "ID:",
          countryId,
        );
      }
    }
  }

  // Get State ID
  if (state && countryId > 0) {
    const statesResult = await getStates(state);
    if (statesResult.success && statesResult.data) {
      // Try exact match first (by abbreviation or name)
      let stateMatch = statesResult.data.find(
        (s) =>
          s.StateAbb?.toUpperCase() === state.toUpperCase() ||
          s.StateName?.toUpperCase() === state.toUpperCase(),
      );
      // If no exact match, try partial match
      if (!stateMatch) {
        stateMatch = statesResult.data.find(
          (s) =>
            s.StateName?.toUpperCase().includes(state.toUpperCase()) ||
            state.toUpperCase().includes(s.StateName?.toUpperCase()),
        );
      }
      if (stateMatch) {
        stateId = stateMatch.StateId;
        shippingDebugLog(
          "[GetLocationIds] ✅ Found State:",
          stateMatch.StateName,
          "ID:",
          stateId,
        );
      }
    }
  }

  // Get City ID
  if (city && stateId > 0) {
    const citiesResult = await getCities(city);
    if (citiesResult.success && citiesResult.data) {
      // Try exact match first
      let cityMatch = citiesResult.data.find(
        (c) => c.CityName?.toUpperCase() === city.toUpperCase(),
      );
      // If no exact match, try partial match
      if (!cityMatch) {
        cityMatch = citiesResult.data.find(
          (c) =>
            c.CityName?.toUpperCase().includes(city.toUpperCase()) ||
            city.toUpperCase().includes(c.CityName?.toUpperCase()),
        );
      }
      if (cityMatch) {
        cityId = cityMatch.CityId;
        shippingDebugLog(
          "[GetLocationIds] ✅ Found City:",
          cityMatch.CityName,
          "ID:",
          cityId,
        );
      }
    }
  }

  shippingDebugLog("[GetLocationIds] ========== FINAL RESULT ==========");
  shippingDebugLog(
    "[GetLocationIds] CityId:",
    cityId,
    "StateId:",
    stateId,
    "CountryId:",
    countryId,
  );
  shippingDebugLog("[GetLocationIds] =================================");

  if (cityId > 0 && stateId > 0 && countryId > 0) {
    return {
      success: true,
      CityId: cityId,
      StateId: stateId,
      CountryId: countryId,
      source: "fallback",
    };
  }

  return {
    success: false,
    error: "Could not find all required location IDs",
    CityId: cityId,
    StateId: stateId,
    CountryId: countryId,
  };
};

module.exports = {
  getShipperInfo,
  getShipper,
  updateShipperSetting,
  addOrEditPackage,
  addOrEditProduct,
  addressAutocomplete,
  getCities,
  getStates,
  getCountries,
  getLocationIds,
  getCarrierRates,
  saveShipment,
  createDispatch,
  getTrackingUrl,
  // Validation helpers (exported for use in controllers)
  validatePhone,
  validatePostalCode,
  validateCountryId,
  validateWeight,
  validateDimensions,
  validateName,
  validateEmail,
};
