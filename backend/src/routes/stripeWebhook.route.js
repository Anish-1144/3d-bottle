const express = require("express");
const router = express.Router();
const { handleStripeWebhook } = require("../controllers/stripeWebhook.controller");

router.post("/", handleStripeWebhook);

module.exports = router;
