const express = require('express');
const { createPaymentIntentHandler } = require('../controllers/payment.controller');

const router = express.Router();

router.post('/create-payment-intent', createPaymentIntentHandler);

module.exports = router;
