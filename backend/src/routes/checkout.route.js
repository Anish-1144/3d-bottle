const express = require("express");
const router = express.Router();
const {
  savePendingCheckout,
  linkPendingCheckout,
  finalizeCheckout,
} = require("../controllers/checkout.controller");

router.post("/pending", savePendingCheckout);
router.patch("/pending/:id/link", linkPendingCheckout);
router.post("/finalize", finalizeCheckout);

module.exports = router;
