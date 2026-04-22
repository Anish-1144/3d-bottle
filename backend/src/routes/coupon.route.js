const express = require('express');
const router = express.Router();
const { validateCoupon, checkFirstOrder } = require('../controllers/coupon.controller');

// Public: validate coupon at checkout
router.post('/validate', validateCoupon);
// Public: check if customer's first order (by email)
router.get('/first-order-check', checkFirstOrder);

module.exports = router;
