const Coupon = require('../models/Coupon.model');
const Order = require('../models/Order.model');

/**
 * Validate a coupon for checkout (public).
 * Body: { code, email?, subtotal, setup_fee, shipping_amount, is_first_order }
 * Returns: { valid, message, discount_amount, discount_type, coupon_code }
 */
const validateCoupon = async (req, res) => {
  try {
    const { code, email, subtotal = 0, setup_fee = 0, shipping_amount = 0, is_first_order } = req.body;
    const normalizedCode = (code || '').trim().toUpperCase();
    if (!normalizedCode) {
      return res.status(400).json({ valid: false, message: 'Coupon code is required.' });
    }

    const coupon = await Coupon.findOne({ code: normalizedCode, active: true });
    if (!coupon) {
      return res.status(200).json({ valid: false, message: 'Invalid or expired coupon code.' });
    }

    const now = new Date();
    if (coupon.valid_from && now < coupon.valid_from) {
      return res.status(200).json({ valid: false, message: 'This coupon is not yet valid.' });
    }
    if (coupon.valid_until && now > coupon.valid_until) {
      return res.status(200).json({ valid: false, message: 'This coupon has expired.' });
    }
    if (coupon.max_uses != null && coupon.used_count >= coupon.max_uses) {
      return res.status(200).json({ valid: false, message: 'This coupon has reached its usage limit.' });
    }

    if (coupon.first_order_only && !is_first_order) {
      return res.status(200).json({ valid: false, message: 'This coupon is valid only for your first order.' });
    }

    const orderTotal = subtotal + setup_fee + shipping_amount;
    if (coupon.min_order > 0 && subtotal < coupon.min_order) {
      return res.status(200).json({
        valid: false,
        message: `Minimum order of $${coupon.min_order.toFixed(2)} required for this coupon.`,
      });
    }

    let discountAmount = 0;
    if (coupon.discount_type === 'waive_setup_fee') {
      // Waive full setup fee or up to coupon.value if set
      discountAmount = coupon.value > 0 ? Math.min(setup_fee, coupon.value) : Number(setup_fee) || 0;
    } else if (coupon.discount_type === 'percent') {
      discountAmount = (orderTotal * Math.min(100, coupon.value)) / 100;
    } else if (coupon.discount_type === 'fixed') {
      discountAmount = Math.min(coupon.value, orderTotal);
    }

    if (discountAmount <= 0) {
      return res.status(200).json({
        valid: true,
        message: 'Coupon applied.',
        discount_amount: 0,
        discount_type: coupon.discount_type,
        coupon_code: coupon.code,
        description: coupon.description,
      });
    }

    return res.status(200).json({
      valid: true,
      message: 'Coupon applied.',
      discount_amount: Math.round(discountAmount * 100) / 100,
      discount_type: coupon.discount_type,
      coupon_code: coupon.code,
      description: coupon.description,
    });
  } catch (error) {
    console.error('[validateCoupon]', error);
    res.status(500).json({ valid: false, message: 'Failed to validate coupon.' });
  }
};

/**
 * Check if email has any completed orders (for first-order logic).
 * GET /api/coupons/first-order-check?email=...
 */
const checkFirstOrder = async (req, res) => {
  try {
    const email = (req.query.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ is_first_order: true, message: 'Email required.' });
    }
    const count = await Order.countDocuments({
      'shipping_address.email': email,
      payment_status: 'success',
    });
    return res.json({ is_first_order: count === 0 });
  } catch (error) {
    console.error('[checkFirstOrder]', error);
    res.status(500).json({ is_first_order: true, message: 'Failed to check.' });
  }
};

// --- Admin ---

const listCoupons = async (req, res) => {
  try {
    const coupons = await Coupon.find().sort({ createdAt: -1 }).lean();
    res.json(coupons);
  } catch (error) {
    console.error('[listCoupons]', error);
    res.status(500).json({ message: error.message });
  }
};

const createCoupon = async (req, res) => {
  try {
    const {
      code,
      description,
      discount_type,
      value,
      min_order,
      max_uses,
      first_order_only,
      valid_from,
      valid_until,
      active,
    } = req.body;

    if (!code || !discount_type) {
      return res.status(400).json({ message: 'Code and discount_type are required.' });
    }
    if (!['percent', 'fixed', 'waive_setup_fee'].includes(discount_type)) {
      return res.status(400).json({ message: 'Invalid discount_type. Use percent, fixed, or waive_setup_fee.' });
    }
    if (typeof value !== 'number' && (discount_type === 'percent' || discount_type === 'fixed')) {
      return res.status(400).json({ message: 'Value must be a number.' });
    }
    if (discount_type === 'percent' && (value < 0 || value > 100)) {
      return res.status(400).json({ message: 'Percent value must be between 0 and 100.' });
    }
    if (discount_type === 'fixed' && value < 0) {
      return res.status(400).json({ message: 'Fixed value must be >= 0.' });
    }

    const normalizedCode = code.trim().toUpperCase();
    const existing = await Coupon.findOne({ code: normalizedCode });
    if (existing) {
      return res.status(400).json({ message: 'A coupon with this code already exists.' });
    }

    const coupon = new Coupon({
      code: normalizedCode,
      description: description || '',
      discount_type,
      value: discount_type === 'waive_setup_fee' ? 0 : value,
      min_order: min_order != null ? Number(min_order) : 0,
      max_uses: max_uses != null && max_uses !== '' ? Number(max_uses) : null,
      first_order_only: Boolean(first_order_only),
      valid_from: valid_from ? new Date(valid_from) : null,
      valid_until: valid_until ? new Date(valid_until) : null,
      active: active !== false,
    });
    await coupon.save();
    res.status(201).json(coupon);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: 'A coupon with this code already exists.' });
    }
    console.error('[createCoupon]', error);
    res.status(500).json({ message: error.message });
  }
};

const updateCoupon = async (req, res) => {
  try {
    const coupon = await Coupon.findById(req.params.id);
    if (!coupon) {
      return res.status(404).json({ message: 'Coupon not found.' });
    }
    const {
      description,
      discount_type,
      value,
      min_order,
      max_uses,
      first_order_only,
      valid_from,
      valid_until,
      active,
    } = req.body;

    if (discount_type != null && !['percent', 'fixed', 'waive_setup_fee'].includes(discount_type)) {
      return res.status(400).json({ message: 'Invalid discount_type.' });
    }
    if (discount_type != null) coupon.discount_type = discount_type;
    if (description !== undefined) coupon.description = description;
    if (value !== undefined) coupon.value = discount_type === 'waive_setup_fee' ? 0 : value;
    if (min_order !== undefined) coupon.min_order = Number(min_order);
    if (max_uses !== undefined) coupon.max_uses = max_uses === '' || max_uses == null ? null : Number(max_uses);
    if (first_order_only !== undefined) coupon.first_order_only = Boolean(first_order_only);
    if (valid_from !== undefined) coupon.valid_from = valid_from ? new Date(valid_from) : null;
    if (valid_until !== undefined) coupon.valid_until = valid_until ? new Date(valid_until) : null;
    if (active !== undefined) coupon.active = Boolean(active);

    await coupon.save();
    res.json(coupon);
  } catch (error) {
    console.error('[updateCoupon]', error);
    res.status(500).json({ message: error.message });
  }
};

const deleteCoupon = async (req, res) => {
  try {
    const coupon = await Coupon.findByIdAndDelete(req.params.id);
    if (!coupon) {
      return res.status(404).json({ message: 'Coupon not found.' });
    }
    res.json({ message: 'Coupon deleted.' });
  } catch (error) {
    console.error('[deleteCoupon]', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * Increment used_count for a coupon (called when order is placed with this coupon).
 */
const incrementCouponUsage = async (code) => {
  if (!code) return;
  await Coupon.findOneAndUpdate(
    { code: (code || '').trim().toUpperCase() },
    { $inc: { used_count: 1 } }
  );
};

module.exports = {
  validateCoupon,
  checkFirstOrder,
  listCoupons,
  createCoupon,
  updateCoupon,
  deleteCoupon,
  incrementCouponUsage,
};
