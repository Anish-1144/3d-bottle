const mongoose = require('mongoose');

const couponSchema = new mongoose.Schema({
  code: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    uppercase: true,
  },
  description: {
    type: String,
    default: '',
  },
  // 'percent' | 'fixed' | 'waive_setup_fee'
  discount_type: {
    type: String,
    required: true,
    enum: ['percent', 'fixed', 'waive_setup_fee'],
  },
  // For percent: 0-100; for fixed: amount in dollars; for waive_setup_fee: ignored (waives full setup fee)
  value: {
    type: Number,
    required: true,
    min: 0,
  },
  // Optional: minimum order subtotal (before discount) in dollars
  min_order: {
    type: Number,
    default: 0,
  },
  // Optional: max number of times this coupon can be used (null = unlimited)
  max_uses: {
    type: Number,
    default: null,
  },
  used_count: {
    type: Number,
    default: 0,
  },
  // If true, only valid for customer's first order (by email)
  first_order_only: {
    type: Boolean,
    default: false,
  },
  valid_from: {
    type: Date,
    default: null,
  },
  valid_until: {
    type: Date,
    default: null,
  },
  active: {
    type: Boolean,
    default: true,
  },
}, {
  timestamps: true,
});

// Index for fast lookup by code
couponSchema.index({ code: 1 });
couponSchema.index({ active: 1, code: 1 });

module.exports = mongoose.model('Coupon', couponSchema);
