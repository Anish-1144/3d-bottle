const {
  getShipperInfo,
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
} = require("../services/shipping.service");

/** Verbose shipping HTTP traces — set BACKEND_VERBOSE_LOGS=true in .env. */
function shippingDebugLog(...args) {
  const on =
    process.env.BACKEND_VERBOSE_LOGS === "true" ||
    process.env.BACKEND_VERBOSE_LOGS === "1" ||
    process.env.SHIPPING_DEBUG_LOGS === "true" ||
    process.env.SHIPPING_DEBUG_LOGS === "1";
  if (on) console.log(...args);
}

/**
 * Get Shipper Info
 * GET /api/shipping/shipper-info
 * Returns PackageId, ProductId, and other account information
 */
const handleGetShipperInfo = async (req, res) => {
  try {
    const result = await getShipperInfo();

    if (result.success) {
      return res.json({
        Success: true,
        ...result.data,
      });
    }

    return res.status(400).json({
      Success: false,
      ErrorMessage: result.error,
    });
  } catch (error) {
    console.error("Get shipper info controller error:", error);
    return res.status(500).json({
      Success: false,
      ErrorMessage: error.message || "Internal server error",
    });
  }
};

/**
 * Add or Edit Package
 * POST /api/shipping/package
 * Body: { PackageId: 0 (new) or >0 (edit), PackageName: "Bottle Box" }
 */
const handleAddOrEditPackage = async (req, res) => {
  try {
    const { PackageId, PackageName } = req.body;

    if (!PackageName || PackageName.trim().length === 0) {
      return res.status(400).json({
        Success: false,
        ErrorMessage: "PackageName is required",
      });
    }

    const result = await addOrEditPackage({
      PackageId: PackageId || 0,
      PackageName: PackageName.trim(),
    });

    if (result.success) {
      return res.json({
        Success: true,
        Package: result.data,
      });
    }

    return res.status(400).json({
      Success: false,
      ErrorMessage: result.error,
    });
  } catch (error) {
    console.error("Add/Edit package controller error:", error);
    return res.status(500).json({
      Success: false,
      ErrorMessage: error.message || "Internal server error",
    });
  }
};

/**
 * Add or Edit Product
 * POST /api/shipping/product
 * Body: { ProductID: 0 (new) or >0 (edit), ProductName: "Custom Label Bottle", IsDangerous: false, IsShipToFromUSA: true }
 */
const handleAddOrEditProduct = async (req, res) => {
  try {
    shippingDebugLog("[AddOrEditProduct] ========== REQUEST ==========");
    shippingDebugLog(
      "[AddOrEditProduct] Incoming Request Body:",
      JSON.stringify(req.body, null, 2),
    );
    shippingDebugLog("[AddOrEditProduct] =============================");

    const { ProductID, ProductName, IsDangerous, IsShipToFromUSA } = req.body;

    if (!ProductName || ProductName.trim().length === 0) {
      console.error(
        "[AddOrEditProduct] Validation Error: ProductName is required or empty",
      );
      return res.status(400).json({
        Success: false,
        ErrorMessage: "ProductName is required",
      });
    }

    const payload = {
      ProductID: ProductID || 0,
      ProductName: ProductName.trim(),
      IsDangerous: IsDangerous || false,
      IsShipToFromUSA: IsShipToFromUSA !== undefined ? IsShipToFromUSA : true,
    };
    shippingDebugLog(
      "[AddOrEditProduct] Calling service with payload:",
      JSON.stringify(payload, null, 2),
    );

    const result = await addOrEditProduct(payload);

    shippingDebugLog("[AddOrEditProduct] ========== RESPONSE ==========");
    if (result.success) {
      const productData = result.data;
      shippingDebugLog(
        "[AddOrEditProduct] Success: Product data:",
        JSON.stringify(productData, null, 2),
      );
      shippingDebugLog("[AddOrEditProduct] =============================");
      return res.json({
        Success: true,
        Product: productData,
        ProductID: productData.ProductID || productData.Data?.ProductID,
      });
    }

    console.error("[AddOrEditProduct] Service returned error:", result.error);
    shippingDebugLog("[AddOrEditProduct] =============================");
    return res.status(400).json({
      Success: false,
      ErrorMessage: result.error,
    });
  } catch (error) {
    console.error("[AddOrEditProduct] ========== EXCEPTION ==========");
    console.error("[AddOrEditProduct] Error Message:", error.message);
    console.error("[AddOrEditProduct] Stack:", error.stack);
    shippingDebugLog("[AddOrEditProduct] =============================");
    return res.status(500).json({
      Success: false,
      ErrorMessage: error.message || "Internal server error",
    });
  }
};

/**
 * Address: AUTO (autocomplete) or MANUAL (fallback validation)
 * GET /api/shipping/address-autocomplete?search=123 Main&city=Calgary&state=Alberta&country=Canada
 * - AUTO: user selects from suggested addresses (SmartT AddressAutocomplete).
 * - MANUAL: when no suggestions, fallback validates using city/state/country (getLocationIds).
 */
const handleAddressAutocomplete = async (req, res) => {
  try {
    const { search, city, state, country, postalCode } = req.query;

    if (!search || search.trim().length === 0) {
      return res.status(400).json({
        success: false,
        error: "Search query is required",
      });
    }

    // --- ADDRESS: try AUTO (autocomplete) first ---
    shippingDebugLog(
      "[AddressAutocomplete] Address flow: trying AUTO (autocomplete) first",
    );
    const result = await addressAutocomplete(search.trim());

    if (result.success) {
      // If we got addresses from autocomplete → AUTO address
      if (result.data && result.data.length > 0) {
        shippingDebugLog(
          "[AddressAutocomplete] Address type: AUTO (autocomplete) — returning",
          result.data.length,
          "suggestion(s)",
        );
        return res.json({
          Success: true,
          Data: result.data,
          Message: null,
        });
      }

      // If autocomplete returned empty → try MANUAL address fallback (city/state/country)
      if (result.data && result.data.length === 0) {
        shippingDebugLog(
          "[AddressAutocomplete] AUTO returned no results; trying MANUAL address fallback (city/state/country)...",
        );

        // Only use fallback if we have city, state, and country
        if (city && state && country) {
          shippingDebugLog(
            "[AddressAutocomplete] MANUAL address: using fallback with:",
            { city, state, country, postalCode },
          );

          try {
            const fallbackResult = await getLocationIds({
              city: city.trim(),
              state: state.trim(),
              country: country.trim(),
              address: search.trim(),
              postalCode: postalCode ? postalCode.trim() : undefined,
            });

            if (fallbackResult.success) {
              // Return a synthetic address object with the IDs we found (MANUAL address validated)
              const syntheticAddress = {
                CityId: fallbackResult.CityId,
                StateId: fallbackResult.StateId,
                CountryId: fallbackResult.CountryId,
                CityName: city.trim().toUpperCase(),
                StateName: state.trim().toUpperCase(),
                CountryName: country.trim(),
                Address: search.trim(),
                PostalCode: postalCode ? postalCode.trim() : "",
                Success: true,
                Message: `Address validated using ${fallbackResult.source} method`,
              };

              shippingDebugLog(
                "[AddressAutocomplete] Address type: MANUAL (fallback) — validated via",
                fallbackResult.source,
              );
              return res.json({
                Success: true,
                Data: [syntheticAddress],
                Message: `Address validated using ${fallbackResult.source} method`,
              });
            } else {
              shippingDebugLog(
                "[AddressAutocomplete] MANUAL fallback failed:",
                fallbackResult.error,
              );
            }
          } catch (fallbackError) {
            console.error(
              "[AddressAutocomplete] MANUAL fallback error:",
              fallbackError,
            );
          }
        } else {
          shippingDebugLog(
            "[AddressAutocomplete] Cannot use MANUAL fallback — missing city, state, or country",
          );
        }

        // No AUTO results and no MANUAL fallback (or fallback failed)
        shippingDebugLog(
          "[AddressAutocomplete] No address found: neither AUTO nor MANUAL validation succeeded",
        );
        return res.json({
          Success: true,
          Data: [],
          Message:
            result.message ||
            "No addresses found matching your search. Please provide city, state, and country for manual validation.",
        });
      }
    }

    return res.status(400).json({
      Success: false,
      ErrorMessage: result.error,
      Data: [],
    });
  } catch (error) {
    console.error("Address autocomplete controller error:", error);
    return res.status(500).json({
      Success: false,
      ErrorMessage: error.message || "Internal server error",
      Data: [],
    });
  }
};

/**
 * Carrier Rate
 * POST /api/shipping/carrier-rates
 * Fetches shipping rates for the given address and shipment (used after address is set — auto or manual).
 */
const handleGetCarrierRates = async (req, res) => {
  try {
    const rateRequest = req.body;

    // --- CARRIER RATE: incoming request ---
    shippingDebugLog("[GetCarrierRates] ========== CARRIER RATE REQUEST ==========");
    shippingDebugLog(
      "[GetCarrierRates] Incoming Request Body:",
      JSON.stringify(rateRequest, null, 2),
    );
    shippingDebugLog("[GetCarrierRates] ==========================================");

    // Validate required fields
    if (
      !rateRequest.ShipmentCustomers ||
      !Array.isArray(rateRequest.ShipmentCustomers) ||
      rateRequest.ShipmentCustomers.length === 0
    ) {
      console.error(
        "[GetCarrierRates] Validation Error: ShipmentCustomers is required",
      );
      return res.status(400).json({
        Success: false,
        ErrorMessage: "ShipmentCustomers is required",
        Response: [],
      });
    }

    if (
      !rateRequest.ShipmentItems ||
      !Array.isArray(rateRequest.ShipmentItems) ||
      rateRequest.ShipmentItems.length === 0
    ) {
      console.error(
        "[GetCarrierRates] Validation Error: ShipmentItems is required",
      );
      return res.status(400).json({
        Success: false,
        ErrorMessage: "ShipmentItems is required",
        Response: [],
      });
    }

    const result = await getCarrierRates(rateRequest);

    // --- CARRIER RATE: response ---
    shippingDebugLog(
      "[GetCarrierRates] ========== CARRIER RATE RESPONSE ==========",
    );
    if (result.success) {
      shippingDebugLog(
        "[GetCarrierRates] Success: Found",
        result.data?.length || 0,
        "carrier rate option(s)",
      );
      shippingDebugLog(
        "[GetCarrierRates] Response Data:",
        JSON.stringify(result.data, null, 2),
      );
      shippingDebugLog(
        "[GetCarrierRates] ==========================================",
      );
      return res.json({
        Success: true,
        Response: result.data,
      });
    }

    console.error("[GetCarrierRates] Error:", result.error);
    shippingDebugLog("[GetCarrierRates] =============================");
    return res.status(400).json({
      Success: false,
      ErrorMessage: result.error,
      Response: [],
    });
  } catch (error) {
    console.error("[GetCarrierRates] ========== EXCEPTION ==========");
    console.error("[GetCarrierRates] Error Message:", error.message);
    console.error("[GetCarrierRates] Stack:", error.stack);
    console.error("[GetCarrierRates] =============================");
    return res.status(500).json({
      Success: false,
      ErrorMessage: error.message || "Internal server error",
      Response: [],
    });
  }
};

/**
 * Save Shipment
 * POST /api/shipping/save-shipment
 * Saves a quote/locks the rate after user selects a carrier
 */
const handleSaveShipment = async (req, res) => {
  try {
    const saveRequest = req.body;

    // Log incoming request
    shippingDebugLog("[SaveShipment] ========== REQUEST ==========");
    shippingDebugLog(
      "[SaveShipment] Incoming Request Body:",
      JSON.stringify(saveRequest, null, 2),
    );
    shippingDebugLog("[SaveShipment] =============================");

    // Validate required fields
    if (
      !saveRequest.ShipmentCustomers ||
      !Array.isArray(saveRequest.ShipmentCustomers) ||
      saveRequest.ShipmentCustomers.length === 0
    ) {
      console.error(
        "[SaveShipment] Validation Error: ShipmentCustomers is required",
      );
      return res.status(400).json({
        Success: false,
        ErrorMessage: "ShipmentCustomers is required",
        ShipmentResponse: null,
      });
    }

    if (
      !saveRequest.ShipmentItems ||
      !Array.isArray(saveRequest.ShipmentItems) ||
      saveRequest.ShipmentItems.length === 0
    ) {
      console.error(
        "[SaveShipment] Validation Error: ShipmentItems is required",
      );
      return res.status(400).json({
        Success: false,
        ErrorMessage: "ShipmentItems is required",
        ShipmentResponse: null,
      });
    }

    if (!saveRequest.SelectedCarrier) {
      console.error(
        "[SaveShipment] Validation Error: SelectedCarrier is required",
      );
      return res.status(400).json({
        Success: false,
        ErrorMessage: "SelectedCarrier is required",
        ShipmentResponse: null,
      });
    }

    const result = await saveShipment(saveRequest);

    // Log response
    shippingDebugLog("[SaveShipment] ========== RESPONSE ==========");
    if (result.success) {
      shippingDebugLog(
        "[SaveShipment] Success: ShipmentId:",
        result.data?.ShipmentId,
      );
      shippingDebugLog(
        "[SaveShipment] Response Data:",
        JSON.stringify(result.data, null, 2),
      );
      shippingDebugLog("[SaveShipment] =============================");
      return res.json({
        Success: true,
        Message: "Shipment saved successfully",
        ShipmentResponse: result.data,
      });
    }

    console.error("[SaveShipment] Error:", result.error);
    shippingDebugLog("[SaveShipment] =============================");
    return res.status(400).json({
      Success: false,
      ErrorMessage: result.error,
      ShipmentResponse: null,
    });
  } catch (error) {
    console.error("[SaveShipment] ========== EXCEPTION ==========");
    console.error("[SaveShipment] Error Message:", error.message);
    console.error("[SaveShipment] Stack:", error.stack);
    console.error("[SaveShipment] =============================");
    return res.status(500).json({
      Success: false,
      ErrorMessage: error.message || "Internal server error",
      ShipmentResponse: null,
    });
  }
};

/**
 * Create Dispatch
 * POST /api/shipping/create-dispatch
 */
const handleCreateDispatch = async (req, res) => {
  try {
    const dispatchRequest = req.body;

    // Validate required fields
    if (
      !dispatchRequest.ShipmentCustomers ||
      !Array.isArray(dispatchRequest.ShipmentCustomers) ||
      dispatchRequest.ShipmentCustomers.length === 0
    ) {
      return res.status(400).json({
        Success: false,
        ErrorMessage: "ShipmentCustomers is required",
        ShipmentResponse: null,
      });
    }

    if (
      !dispatchRequest.ShipmentItems ||
      !Array.isArray(dispatchRequest.ShipmentItems) ||
      dispatchRequest.ShipmentItems.length === 0
    ) {
      return res.status(400).json({
        Success: false,
        ErrorMessage: "ShipmentItems is required",
        ShipmentResponse: null,
      });
    }

    if (!dispatchRequest.SelectedCarrier) {
      return res.status(400).json({
        Success: false,
        ErrorMessage: "SelectedCarrier is required",
        ShipmentResponse: null,
      });
    }

    const result = await createDispatch(dispatchRequest);

    if (result.success) {
      return res.json({
        Success: true,
        ShipmentResponse: result.data,
      });
    }

    return res.status(400).json({
      Success: false,
      ErrorMessage: result.error,
      ShipmentResponse: null,
    });
  } catch (error) {
    console.error("Create dispatch controller error:", error);
    return res.status(500).json({
      Success: false,
      ErrorMessage: error.message || "Internal server error",
      ShipmentResponse: null,
    });
  }
};

/**
 * Get Tracking URL
 * GET /api/shipping/tracking-url?shipmentId=###
 */
const handleGetTrackingUrl = async (req, res) => {
  try {
    const { shipmentId } = req.query;

    if (!shipmentId) {
      return res.status(400).json({
        Success: false,
        ErrorMessage: "shipmentId is required",
        Data: null,
      });
    }

    const result = await getTrackingUrl(shipmentId);

    if (result.success) {
      return res.json({
        Success: true,
        Data: result.data,
      });
    }

    return res.status(400).json({
      Success: false,
      ErrorMessage: result.error,
      Data: null,
    });
  } catch (error) {
    console.error("Get tracking URL controller error:", error);
    return res.status(500).json({
      Success: false,
      ErrorMessage: error.message || "Internal server error",
      Data: null,
    });
  }
};

/**
 * Get Cities
 * GET /api/shipping/cities?search=Calgary
 */
const handleGetCities = async (req, res) => {
  try {
    const { search } = req.query;
    const result = await getCities(search || "");

    if (result.success) {
      return res.json({
        Success: true,
        Cities: result.data,
      });
    }

    return res.status(400).json({
      Success: false,
      ErrorMessage: result.error,
      Cities: [],
    });
  } catch (error) {
    console.error("Get cities controller error:", error);
    return res.status(500).json({
      Success: false,
      ErrorMessage: error.message || "Internal server error",
      Cities: [],
    });
  }
};

/**
 * Get States
 * GET /api/shipping/states?search=Alberta
 */
const handleGetStates = async (req, res) => {
  try {
    const { search } = req.query;
    const result = await getStates(search || "");

    if (result.success) {
      return res.json({
        Success: true,
        States: result.data,
      });
    }

    return res.status(400).json({
      Success: false,
      ErrorMessage: result.error,
      States: [],
    });
  } catch (error) {
    console.error("Get states controller error:", error);
    return res.status(500).json({
      Success: false,
      ErrorMessage: error.message || "Internal server error",
      States: [],
    });
  }
};

/**
 * Get Countries
 * GET /api/shipping/countries
 */
const handleGetCountries = async (req, res) => {
  try {
    const result = await getCountries();

    if (result.success) {
      return res.json({
        Success: true,
        Countries: result.data,
      });
    }

    return res.status(400).json({
      Success: false,
      ErrorMessage: result.error,
      Countries: [],
    });
  } catch (error) {
    console.error("Get countries controller error:", error);
    return res.status(500).json({
      Success: false,
      ErrorMessage: error.message || "Internal server error",
      Countries: [],
    });
  }
};

/**
 * MANUAL ADDRESS: Get Location IDs (CityId, StateId, CountryId)
 * POST /api/shipping/location-ids
 * Body: { city, state, country, address?, postalCode? }
 * Used when address is entered manually (not from autocomplete).
 */
const handleGetLocationIds = async (req, res) => {
  try {
    const { city, state, country, address, postalCode } = req.body;

    shippingDebugLog("[GetLocationIds] MANUAL ADDRESS: resolving location IDs for", {
      city,
      state,
      country,
    });

    if (!city || !state || !country) {
      return res.status(400).json({
        Success: false,
        ErrorMessage: "city, state, and country are required",
      });
    }

    const result = await getLocationIds({
      city,
      state,
      country,
      address,
      postalCode,
    });

    if (result.success) {
      shippingDebugLog(
        "[GetLocationIds] MANUAL ADDRESS: location IDs resolved, source:",
        result.source,
      );
      return res.json({
        Success: true,
        CityId: result.CityId,
        StateId: result.StateId,
        CountryId: result.CountryId,
        Source: result.source,
      });
    }

    return res.status(400).json({
      Success: false,
      ErrorMessage: result.error || "Could not find all location IDs",
      CityId: result.CityId || 0,
      StateId: result.StateId || 0,
      CountryId: result.CountryId || 0,
    });
  } catch (error) {
    console.error("Get location IDs controller error:", error);
    return res.status(500).json({
      Success: false,
      ErrorMessage: error.message || "Internal server error",
    });
  }
};

module.exports = {
  handleGetShipperInfo,
  handleAddOrEditPackage,
  handleAddOrEditProduct,
  handleAddressAutocomplete,
  handleGetCities,
  handleGetStates,
  handleGetCountries,
  handleGetLocationIds,
  handleGetCarrierRates,
  handleSaveShipment,
  handleCreateDispatch,
  handleGetTrackingUrl,
};
