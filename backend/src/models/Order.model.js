const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema({
  order_id: {
    type: String,
    unique: true,
    required: true
  },
  design_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Design',
    required: true
  },
  quantity: {
    type: Number,
    required: true,
    min: 30 // Minimum order: 1 case (30 bottles)
  },
  total_price: {
    type: Number,
    required: true
  },
  payment_status: {
    type: String,
    enum: ['pending', 'success', 'failed'],
    default: 'pending'
  },
  stripe_payment_intent_id: {
    type: String,
    default: null
  },
  order_status: {
    type: String,
    enum: ['pending', 'preparing', 'dispatched', 'in_transit', 'delivered', 'pending_production', 'printing', 'packed', 'shipped', 'cancelled'],
    default: 'pending'
  },
  delivery_method: {
    type: String,
    enum: ['pickup', 'shipping', 'local_delivery'],
    default: 'shipping'
  },
  shipping_address: {
    company_name: String,
    full_name: String,
    email: String,
    phone: String,
    address: String,
    address2: String,
    cityName: String,
    stateName: String,
    countryName: String,
    postalCode: String,
    // SmartT API IDs
    cityId: Number,
    stateId: Number,
    countryId: Number,
    // Legacy fields for backward compatibility
    address1: String,
    zip: String,
    country: String,
    city: String
  },
  // Carrier and shipping information
  selectedCarrier: {
    CarrierId: Number,
    CarrierName: String,
    ServiceName: String,
    ServiceCode: String,
    TransitDays: String,
    Price: Number,
    Currency: String,
    CarrierQuoteNumber: String,
    IsPriceInUsd: Boolean
  },
  // Saved shipment information (from SaveShipment API - before dispatch)
  savedShipment: {
    ShipmentId: Number, // From SaveShipment API
    AccountId: Number,
    ShipperName: String,
    Quantity: Number,
    ShipmentWeight: Number,
    ShipmentGuid: String,
    ShipmentCustomerId: Number,
    ShipmentShipperId: Number,
    ReferenceNumber: String,
    PO: String,
    ShipmentDate: Date
  },
  // Shipment information (after dispatch)
  shipment: {
    ShipmentId: Number,
    TrackingNumber: String,
    TrackingUrl: String,
    SmarttBLNumber: String,
    PickUpNumber: String,
    BolPath: String, // URL to print label
    CarrierName: String,
    TransitDays: String
  },
  label_image: {
    type: String,
    default: ''
  },
  bottle_snapshot: {
    type: String,
    default: ''
  },
  print_pdf: {
    type: String,
    default: ''
  },
  // Coupon applied at checkout
  coupon_code: {
    type: String,
    default: null
  },
  coupon_discount: {
    type: Number,
    default: 0
  },
  notes: {
    type: String,
    default: ''
  },
  /** custom_label = user artwork; company_label = standard Emerald Water label */
  order_type: {
    type: String,
    enum: ['custom_label', 'company_label'],
    default: 'custom_label'
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('Order', orderSchema);

