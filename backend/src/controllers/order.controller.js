const mongoose = require('mongoose');
const Order = require('../models/Order.model');
const Design = require('../models/Design.model');
const { getPaymentIntentStatus } = require('../services/stripe.service');
const { sendAdminOrderSummaryEmail } = require('../services/orderEmail.service');
const { incrementCouponUsage } = require('./coupon.controller');
const { HttpError } = require('../utils/HttpError');
const crypto = require('crypto');

function isValidObjectId(id) {
  if (!id || typeof id !== 'string') return false;
  if (id.startsWith('local-')) return false;
  return mongoose.Types.ObjectId.isValid(id) && String(new mongoose.Types.ObjectId(id)) === id;
}

/**
 * Create a single order (shared by HTTP handler and checkout fulfillment).
 * @returns {Promise<import('mongoose').Document>}
 */
async function createOrderFromBody(body) {
  const {
    design_id,
    quantity,
    total_price,
    shipping_address,
    selectedCarrier,
    savedShipment,
    payment_intent_id,
    shipping_method,
    coupon_code,
    coupon_discount,
    notes,
    order_type: orderTypeRaw,
  } = body;
  const requestedOrderType =
    orderTypeRaw === 'company_label'
      ? 'company_label'
      : orderTypeRaw === 'custom_label'
        ? 'custom_label'
        : null;

  if (!isValidObjectId(design_id)) {
    throw new HttpError(
      400,
      'Invalid design. Please add the design to cart from the design page so it is saved, then try checkout again.',
    );
  }

  let paymentOk = false;
  if (payment_intent_id) {
    const paymentStatus = await getPaymentIntentStatus(payment_intent_id);
    if (paymentStatus && paymentStatus.succeeded) {
      const amountPaidCents = paymentStatus.amount;
      const existingOrdersWithPayment = await Order.find({
        stripe_payment_intent_id: payment_intent_id,
      })
        .select('total_price')
        .lean();
      const alreadyAllocated = existingOrdersWithPayment.reduce(
        (sum, o) => sum + (Number(o.total_price) || 0),
        0,
      );
      const orderTotal = Number(total_price) || 0;
      const totalPriceCents = Math.round((alreadyAllocated + orderTotal) * 100);
      if (totalPriceCents <= amountPaidCents) {
        paymentOk = true;
      } else {
        throw new HttpError(
          400,
          'Order total exceeds paid amount. One payment intent can only cover the authorized total.',
        );
      }
    } else {
      throw new HttpError(
        400,
        'Invalid or unpaid payment. Complete payment first.',
      );
    }
  }

  const design = await Design.findById(design_id).maxTimeMS(15000);
  if (!design) {
    throw new HttpError(404, 'Design not found');
  }
  const isCompanyStandard = !!(
    design.design_json && design.design_json.isCompanyStandard
  );
  let order_type = requestedOrderType;
  if (isCompanyStandard && requestedOrderType !== 'company_label') {
    order_type = 'company_label';
  } else if (!isCompanyStandard && requestedOrderType == null) {
    order_type = 'custom_label';
  }

  if (order_type === 'company_label' && !isCompanyStandard) {
    throw new HttpError(
      400,
      'Company label orders must use the standard company design.',
    );
  }
  if (!order_type) order_type = 'custom_label';

  const order_id = `ORD-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  const finalImages = {
    label_image: design.label_image || '',
    print_pdf: design.print_pdf || '',
    bottle_snapshot: design.bottle_snapshot || '',
  };

  const deliveryMethod =
    shipping_method === 'pickup'
      ? 'pickup'
      : shipping_method === 'local_delivery'
        ? 'local_delivery'
        : selectedCarrier
          ? 'shipping'
          : 'pickup';

  const order = new Order({
    order_id,
    design_id,
    quantity,
    total_price,
    delivery_method: deliveryMethod,
    shipping_address,
    selectedCarrier: selectedCarrier || null,
    savedShipment: savedShipment || null,
    label_image: finalImages.label_image ?? '',
    bottle_snapshot: finalImages.bottle_snapshot ?? '',
    print_pdf: finalImages.print_pdf ?? '',
    payment_status: paymentOk ? 'success' : 'pending',
    ...(payment_intent_id && { stripe_payment_intent_id: payment_intent_id }),
    order_status:
      deliveryMethod === 'shipping' && selectedCarrier
        ? 'pending'
        : 'pending_production',
    ...(coupon_code && {
      coupon_code: String(coupon_code).trim().toUpperCase(),
    }),
    ...(coupon_discount != null &&
      coupon_discount > 0 && { coupon_discount: Number(coupon_discount) }),
    ...(notes != null &&
      String(notes).trim() !== '' && { notes: String(notes).trim() }),
    order_type,
  });

  await order.save();

  if (coupon_code && payment_intent_id) {
    const otherWithCoupon = await Order.findOne({
      stripe_payment_intent_id: payment_intent_id,
      coupon_code: String(coupon_code).trim().toUpperCase(),
      _id: { $ne: order._id },
    });
    if (!otherWithCoupon) {
      await incrementCouponUsage(coupon_code);
    }
  }

  sendAdminOrderSummaryEmail({ order, design }).catch((err) => {
    console.error(
      '[CreateOrder] Admin order email failed:',
      err?.message || err,
    );
  });

  return order;
}

// Create order (requires payment_intent_id from Stripe for payment verification)
const createOrder = async (req, res) => {
  try {
    console.log('[CreateOrder] ========== REQUEST ==========');
    console.log('[CreateOrder] Body keys:', Object.keys(req.body || {}));
    const order = await createOrderFromBody(req.body);
    res.status(201).json(order);
  } catch (error) {
    if (error.name === 'HttpError') {
      return res.status(error.status).json({ message: error.message });
    }
    console.error('[CreateOrder] Error creating order:', error.message);
    console.error(
      '[CreateOrder] Validation errors:',
      error.errors ? Object.keys(error.errors) : 'none',
    );
    res.status(500).json({ message: error.message });
  }
};

// Get all orders
const getAllOrders = async (req, res) => {
  try {
    const orders = await Order.find()
      .populate('design_id')
      .sort({ createdAt: -1 })
      .maxTimeMS(25000)
      .limit(1000);
    res.json(orders);
  } catch (error) {
    console.error('Error fetching orders:', error);
    
    if (error.name === 'MongoNetworkTimeoutError' || error.name === 'MongoServerSelectionError') {
      return res.status(503).json({ 
        message: 'Database connection timeout. Please try again later.',
        error: 'Service Unavailable',
        retry: true
      });
    }
    
    res.status(500).json({ message: error.message });
  }
};

// Get orders by authenticated email
const getOrdersByContact = async (req, res) => {
  try {
    // Get email from authenticated user (set by orderAuth middleware)
    const email = req.userEmail;
    
    if (!email) {
      return res.status(400).json({ message: 'Email is required' });
    }

    // Find orders by email
    const query = {
      'shipping_address.email': email.toLowerCase().trim()
    };

    const orders = await Order.find(query)
      .populate('design_id')
      .sort({ createdAt: -1 })
      .maxTimeMS(25000)
      .limit(1000);
    
    res.json(orders);
  } catch (error) {
    console.error('Error fetching orders by contact:', error);
    
    if (error.name === 'MongoNetworkTimeoutError' || error.name === 'MongoServerSelectionError') {
      return res.status(503).json({ 
        message: 'Database connection timeout. Please try again later.',
        error: 'Service Unavailable',
        retry: true
      });
    }
    
    res.status(500).json({ message: error.message });
  }
};

// Get single order
const getOrder = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('design_id')
      .maxTimeMS(15000);

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    res.json(order);
  } catch (error) {
    console.error('Error fetching order:', error);
    
    if (error.name === 'MongoNetworkTimeoutError' || error.name === 'MongoServerSelectionError') {
      return res.status(503).json({ 
        message: 'Database connection timeout. Please try again later.',
        error: 'Service Unavailable',
        retry: true
      });
    }
    
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  createOrder,
  createOrderFromBody,
  getAllOrders,
  getOrder,
  getOrdersByContact,
};

