const mongoose = require('mongoose');

const CartItemSchema = new mongoose.Schema({
  design_id: {
    // Keep as string because frontend may use temporary IDs (e.g. when design save fails)
    // and cart logic doesn't require a DB reference to Design.
    type: String,
    required: true
  },
  design: {
    type: mongoose.Schema.Types.Mixed,
    required: true
  },
  quantity: {
    type: Number,
    required: true,
    min: 1
  },
  price: {
    type: Number,
    required: true,
    min: 0
  },
  capColor: {
    type: String,
    enum: ['white', 'black', 'blue', 'other'],
    default: 'white'
  },
  shrinkWrap: {
    type: Boolean,
    default: false
  },
  orderType: {
    type: String,
    enum: ['custom_label', 'company_label'],
    default: 'custom_label'
  }
});

const CartSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
    index: true
  },
  items: {
    type: [CartItemSchema],
    default: []
  },
  total_price: {
    type: Number,
    default: 0
  },
  created_at: {
    type: Date,
    default: Date.now,
    index: true
  },
  updated_at: {
    type: Date,
    default: Date.now
  },
  last_email_sent: {
    type: Date,
    default: null
  },
  email_sent_count: {
    type: Number,
    default: 0
  },
  is_abandoned: {
    type: Boolean,
    default: false
  },
  is_completed: {
    type: Boolean,
    default: false
  },
  order_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Order',
    default: null
  }
});

// Update updated_at before saving
CartSchema.pre('save', function() {
  this.updated_at = Date.now();
});

// Calculate total price before saving
CartSchema.pre('save', function() {
  if (this.items && this.items.length > 0) {
    // `item.price` is stored as the line subtotal (already includes quantity) on the frontend
    // so we sum item.price directly (do not multiply by quantity again).
    this.total_price = this.items.reduce((sum, item) => sum + (Number(item.price) || 0), 0);
  } else {
    this.total_price = 0;
  }
});

// Index for finding abandoned carts
CartSchema.index({ email: 1, is_completed: 1, created_at: 1 });
CartSchema.index({ is_abandoned: 1, last_email_sent: 1 });

module.exports = mongoose.model('Cart', CartSchema);


