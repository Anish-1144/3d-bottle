const express = require('express');
const router = express.Router();
const {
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
} = require('../controllers/shipping.controller');

// Setup endpoints (one-time setup)
router.get('/shipper-info', handleGetShipperInfo);
router.post('/package', handleAddOrEditPackage);
router.post('/product', handleAddOrEditProduct);

// Address autocomplete - public endpoint
router.get('/address-autocomplete', handleAddressAutocomplete);

// Location lookup endpoints (fallback when autocomplete fails)
router.get('/cities', handleGetCities);
router.get('/states', handleGetStates);
router.get('/countries', handleGetCountries);
router.post('/location-ids', handleGetLocationIds);

// Get carrier rates - public endpoint (used during checkout)
router.post('/carrier-rates', handleGetCarrierRates);

// Save shipment - public endpoint (saves quote after carrier selection)
router.post('/save-shipment', handleSaveShipment);

// Create dispatch - should be protected (admin only)
router.post('/create-dispatch', handleCreateDispatch);

// Get tracking URL - public endpoint
router.get('/tracking-url', handleGetTrackingUrl);

module.exports = router;

