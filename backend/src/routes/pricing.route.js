const express = require('express');
const router = express.Router();
const { getPublicPricing } = require('../controllers/pricing.controller');

router.get('/', getPublicPricing);

module.exports = router;
