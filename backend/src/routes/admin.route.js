const express = require("express");
const router = express.Router();
const adminAuth = require("../middleware/adminAuth.middleware");
const {
  canRegister,
  adminRegister,
  adminLogin,
  getDashboardStats,
  getAllOrders,
  updateOrderStatus,
  getOrderDetails,
  dispatchOrder,
  getShipperHandler,
  updateShipperHandler,
  changePassword,
} = require("../controllers/admin.controller");
const {
  listCoupons,
  createCoupon,
  updateCoupon,
  deleteCoupon,
} = require("../controllers/coupon.controller");
const {
  getAdminPricing,
  updateAdminPricing,
} = require("../controllers/pricing.controller");

// Public routes - no auth required
router.get("/can-register", canRegister);
router.post("/register", adminRegister);
router.post("/login", adminLogin);

// Protected routes - require admin authentication
router.get("/dashboard", adminAuth, getDashboardStats);
router.get("/orders", adminAuth, getAllOrders);
router.get("/orders/:id", adminAuth, getOrderDetails);
router.put("/orders/:id/status", adminAuth, updateOrderStatus);
router.post("/orders/:id/dispatch", adminAuth, dispatchOrder);
router.get("/shipper", adminAuth, getShipperHandler);
router.put("/shipper", adminAuth, updateShipperHandler);
router.put("/change-password", adminAuth, changePassword);

// Coupons (admin)
router.get("/coupons", adminAuth, listCoupons);
router.post("/coupons", adminAuth, createCoupon);
router.put("/coupons/:id", adminAuth, updateCoupon);
router.delete("/coupons/:id", adminAuth, deleteCoupon);

// Pricing config (admin)
router.get("/pricing", adminAuth, getAdminPricing);
router.put("/pricing", adminAuth, updateAdminPricing);

module.exports = router;
