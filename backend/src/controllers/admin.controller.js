const mongoose = require('mongoose');
const Order = require('../models/Order.model');
const Design = require('../models/Design.model');
const Admin = require('../models/Admin.model');
const jwt = require('jsonwebtoken');
const { createDispatch, getShipper, updateShipperSetting } = require('../services/shipping.service');

// Check if registration is allowed (no admin exists yet)
const canRegister = async (req, res) => {
  try {
    const count = await Admin.countDocuments();
    return res.json({ canRegister: count === 0 });
  } catch (error) {
    res.status(500).json({ canRegister: false, message: error.message });
  }
};

// Admin register (only when no admin exists - first-time setup)
const adminRegister = async (req, res) => {
  try {
    const { email, password, name } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }
    if (password.length < 5) {
      return res.status(400).json({ message: 'Password must be at least 5 characters' });
    }
    const existing = await Admin.countDocuments();
    if (existing > 0) {
      return res.status(403).json({ message: 'Admin already exists. Use login.' });
    }
    const admin = new Admin({ email: email.trim().toLowerCase(), password, name: name || '' });
    await admin.save();
    res.status(201).json({
      message: 'Admin account created. You can now log in.',
      success: true,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: 'An admin with this email already exists.' });
    }
    res.status(500).json({ message: error.message || 'Registration failed' });
  }
};

// Admin login (database + bcrypt)
const adminLogin = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const admin = await Admin.findOne({ email: email.trim().toLowerCase() });
    if (!admin) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const match = await admin.comparePassword(password);
    if (!match) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const token = jwt.sign(
      {
        email: admin.email,
        adminId: admin._id.toString(),
        role: 'admin',
        type: 'admin_access',
      },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      message: 'Login successful',
      token,
      user: {
        email: admin.email,
        name: admin.name || admin.email,
        role: 'admin',
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Login failed' });
  }
};

// Get dashboard stats
const getDashboardStats = async (req, res) => {
  try {
    // Add timeouts to prevent hanging queries
    const totalOrders = await Order.countDocuments().maxTimeMS(15000);
    const pendingOrders = await Order.countDocuments({ order_status: 'pending_production' }).maxTimeMS(15000);
    
    // Use aggregation for better performance instead of fetching all orders
    const revenueResult = await Order.aggregate([
      {
        $match: { payment_status: 'success' }
      },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: '$total_price' }
        }
      }
    ], { maxTimeMS: 15000 });
    
    const totalRevenue = revenueResult.length > 0 ? revenueResult[0].totalRevenue : 0;

    res.json({
      totalOrders,
      totalRevenue,
      pendingOrders,
      supportTickets: 0 // Placeholder
    });
  } catch (error) {
    console.error('Error fetching dashboard stats:', error);
    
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

// Get all orders
const getAllOrders = async (req, res) => {
  try {
    const orders = await Order.find()
      .populate('design_id')
      .sort({ createdAt: -1 })
      .maxTimeMS(25000) // Timeout after 25 seconds
      .limit(1000); // Limit results to prevent memory issues
    
    res.json(orders);
  } catch (error) {
    console.error('Error fetching all orders:', error);
    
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

// Update order status
const updateOrderStatus = async (req, res) => {
  try {
    const id = (req.params.id || '').trim();
    const { order_status } = req.body;
    if (!id) return res.status(404).json({ message: 'Order not found' });
    const conditions = [{ order_id: id }];
    if (mongoose.Types.ObjectId.isValid(id) && String(new mongoose.Types.ObjectId(id)) === id) {
      conditions.push({ _id: id });
    }
    const order = await Order.findOneAndUpdate(
      { $or: conditions },
      { order_status },
      { new: true, maxTimeMS: 15000 }
    ).populate('design_id').maxTimeMS(15000);

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    res.json(order);
  } catch (error) {
    console.error('Error updating order status:', error);
    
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

// Get single order details (supports both MongoDB _id and order_id string e.g. ORD-xxx)
const getOrderDetails = async (req, res) => {
  try {
    const id = (req.params.id || '').trim();
    if (!id) {
      return res.status(404).json({ message: 'Order not found' });
    }
    const conditions = [{ order_id: id }];
    if (mongoose.Types.ObjectId.isValid(id) && String(new mongoose.Types.ObjectId(id)) === id) {
      conditions.push({ _id: id });
    }
    const order = await Order.findOne({ $or: conditions })
      .populate('design_id')
      .maxTimeMS(15000);

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    res.json(order);
  } catch (error) {
    console.error('Error fetching order details:', error);
    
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

// Dispatch order (create shipment)
const dispatchOrder = async (req, res) => {
  try {
    const orderId = (req.params.id || '').trim();
    const { dispatchRequest } = req.body;

    // Log incoming dispatch request
    console.log('[DispatchOrder] ========== INCOMING REQUEST ==========');
    console.log('[DispatchOrder] Order ID:', orderId);
    console.log('[DispatchOrder] Request Body:', JSON.stringify(req.body, null, 2));
    console.log('[DispatchOrder] Dispatch Request from frontend:', JSON.stringify(dispatchRequest, null, 2));
    console.log('[DispatchOrder] =====================================');

    if (!orderId) return res.status(404).json({ message: 'Order not found' });
    const conditions = [{ order_id: orderId }];
    if (mongoose.Types.ObjectId.isValid(orderId) && String(new mongoose.Types.ObjectId(orderId)) === orderId) {
      conditions.push({ _id: orderId });
    }
    const order = await Order.findOne({ $or: conditions }).maxTimeMS(15000);
    if (!order) {
      console.error('[DispatchOrder] Order not found:', orderId);
      return res.status(404).json({ message: 'Order not found' });
    }

    // Log order details
    console.log('[DispatchOrder] ========== ORDER DETAILS ==========');
    console.log('[DispatchOrder] Order ID:', order.order_id);
    console.log('[DispatchOrder] Order Status:', order.order_status);
    console.log('[DispatchOrder] Selected Carrier:', order.selectedCarrier ? order.selectedCarrier.CarrierName : 'None');
    console.log('[DispatchOrder] Has Saved Shipment:', !!order.savedShipment);
    if (order.savedShipment) {
      console.log('[DispatchOrder] Saved Shipment ID:', order.savedShipment.ShipmentId);
    }
    console.log('[DispatchOrder] Has Existing Shipment:', !!order.shipment);
    if (order.shipment && order.shipment.ShipmentId) {
      console.log('[DispatchOrder] Existing Shipment ID:', order.shipment.ShipmentId);
    }
    console.log('[DispatchOrder] ====================================');

    // Check if order already dispatched
    if (order.shipment && order.shipment.ShipmentId) {
      console.warn('[DispatchOrder] Order already dispatched. ShipmentId:', order.shipment.ShipmentId);
      return res.status(400).json({ 
        message: 'Order already dispatched',
        shipment: order.shipment 
      });
    }

    // Validate dispatch request
    if (!dispatchRequest) {
      console.error('[DispatchOrder] Dispatch request is missing');
      return res.status(400).json({ message: 'Dispatch request is required' });
    }

    // Call SmartT CreateDispatch API
    // If order has savedShipment with ShipmentId, include it in dispatch request
    if (order.savedShipment && order.savedShipment.ShipmentId) {
      console.log('[DispatchOrder] ========== USING SAVED SHIPMENT ==========');
      console.log('[DispatchOrder] Saved Shipment ID:', order.savedShipment.ShipmentId);
      console.log('[DispatchOrder] Account ID:', order.savedShipment.AccountId);
      console.log('[DispatchOrder] Shipper Name:', order.savedShipment.ShipperName);
      dispatchRequest.ShipmentId = order.savedShipment.ShipmentId;
      console.log('[DispatchOrder] ===========================================');
    }

    console.log('[DispatchOrder] ========== CALLING CREATE DISPATCH ==========');
    const dispatchResult = await createDispatch(dispatchRequest);

    // Log dispatch result
    console.log('[DispatchOrder] ========== DISPATCH RESULT ==========');
    console.log('[DispatchOrder] Success:', dispatchResult.success);
    if (dispatchResult.success) {
      console.log('[DispatchOrder] Shipment ID:', dispatchResult.data?.ShipmentId);
      console.log('[DispatchOrder] Tracking Number:', dispatchResult.data?.TrackingNumber);
      console.log('[DispatchOrder] Tracking URL:', dispatchResult.data?.TrackingUrl);
      console.log('[DispatchOrder] BolPath:', dispatchResult.data?.BolPath);
      console.log('[DispatchOrder] Carrier Name:', dispatchResult.data?.CarrierName);
      console.log('[DispatchOrder] Full Response Data:', JSON.stringify(dispatchResult.data, null, 2));
    } else {
      console.error('[DispatchOrder] Error:', dispatchResult.error);
    }
    console.log('[DispatchOrder] =====================================');

    if (!dispatchResult.success) {
      return res.status(400).json({
        Success: false,
        ErrorMessage: dispatchResult.error,
        ShipmentResponse: null,
      });
    }

    // Update order with shipment information
    const shipmentData = dispatchResult.data;
    console.log('[DispatchOrder] ========== UPDATING ORDER ==========');
    console.log('[DispatchOrder] Updating order with shipment data...');
    
    order.shipment = {
      ShipmentId: shipmentData.ShipmentId,
      TrackingNumber: shipmentData.TrackingNumber,
      TrackingUrl: shipmentData.TrackingUrl,
      SmarttBLNumber: shipmentData.SmarttBLNumber,
      PickUpNumber: shipmentData.PickUpNumber,
      BolPath: shipmentData.BolPath,
      CarrierName: shipmentData.CarrierName,
      TransitDays: shipmentData.TransitDays,
    };
    order.order_status = 'dispatched';

    await order.save();
    console.log('[DispatchOrder] Order updated successfully');
    console.log('[DispatchOrder] New Order Status:', order.order_status);
    console.log('[DispatchOrder] Shipment ID:', order.shipment.ShipmentId);
    console.log('[DispatchOrder] Tracking Number:', order.shipment.TrackingNumber);
    console.log('[DispatchOrder] ====================================');

    // Send response in SmartT API format
    const response = {
      Success: true,
      ShipmentResponse: shipmentData,
    };
    console.log('[DispatchOrder] ========== FINAL RESPONSE ==========');
    console.log('[DispatchOrder] Response:', JSON.stringify(response, null, 2));
    console.log('[DispatchOrder] ====================================');
    
    res.json(response);
  } catch (error) {
    console.error('[DispatchOrder] ========== EXCEPTION ==========');
    console.error('[DispatchOrder] Error Message:', error.message);
    console.error('[DispatchOrder] Error Stack:', error.stack);
    console.error('[DispatchOrder] ===============================');
    res.status(500).json({
      Success: false,
      ErrorMessage: error.message || 'Internal server error',
      ShipmentResponse: null,
    });
  }
};

// Get current shipper (from address) - SmartT GetShipper API
const getShipperHandler = async (req, res) => {
  const start = Date.now();
  console.log('[Admin/Shipper GET] Request started');
  try {
    const result = await getShipper();
    const duration = Date.now() - start;
    console.log('[Admin/Shipper GET] getShipper result:', { success: result.success, hasData: !!result.data, error: result.error });
    if (result.success) {
      console.log('[Admin/Shipper GET] 200 OK', duration, 'ms');
      return res.json({ Success: true, Shipper: result.data });
    }
    console.log('[Admin/Shipper GET] 400 Bad Request -', result.error, '| duration:', duration, 'ms');
    return res.status(400).json({
      Success: false,
      ErrorMessage: result.error,
    });
  } catch (error) {
    const duration = Date.now() - start;
    console.error('[Admin/Shipper GET] 500 Exception after', duration, 'ms:', error.message);
    console.error('[Admin/Shipper GET] Stack:', error.stack);
    return res.status(500).json({
      Success: false,
      ErrorMessage: error.message || 'Internal server error',
    });
  }
};

// Update shipper (from address) - SmartT ShipperSetting API
const updateShipperHandler = async (req, res) => {
  const start = Date.now();
  console.log('[Admin/Shipper PUT] Request started, body keys:', req.body ? Object.keys(req.body) : 'none');
  try {
    const shipperData = req.body;
    if (!shipperData || Object.keys(shipperData).length === 0) {
      console.log('[Admin/Shipper PUT] 400 Bad Request - Shipper data is required (empty body)');
      return res.status(400).json({
        Success: false,
        ErrorMessage: 'Shipper data is required',
      });
    }
    const result = await updateShipperSetting(shipperData);
    const duration = Date.now() - start;
    console.log('[Admin/Shipper PUT] updateShipperSetting result:', { success: result.success, message: result.message, error: result.error });
    if (result.success) {
      console.log('[Admin/Shipper PUT] 200 OK', duration, 'ms');
      return res.json({
        Success: true,
        Message: result.message,
      });
    }
    console.log('[Admin/Shipper PUT] 400 Bad Request -', result.error, '| duration:', duration, 'ms');
    const body = { Success: false, ErrorMessage: result.error };
    if (result.requestId) body.RequestID = result.requestId;
    return res.status(400).json(body);
  } catch (error) {
    const duration = Date.now() - start;
    console.error('[Admin/Shipper PUT] 500 Exception after', duration, 'ms:', error.message);
    console.error('[Admin/Shipper PUT] Stack:', error.stack);
    return res.status(500).json({
      Success: false,
      ErrorMessage: error.message || 'Internal server error',
    });
  }
};

// Change admin password
const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: 'Current password and new password are required' });
    }

    if (newPassword.length < 5) {
      return res.status(400).json({ message: 'New password must be at least 5 characters long' });
    }

    const admin = await Admin.findOne({ email: req.adminEmail });
    if (!admin) {
      return res.status(401).json({ message: 'Admin not found' });
    }

    const match = await admin.comparePassword(currentPassword);
    if (!match) {
      return res.status(401).json({ message: 'Current password is incorrect' });
    }

    admin.password = newPassword;
    await admin.save();

    res.json({
      message: 'Password changed successfully',
      success: true,
    });
  } catch (error) {
    console.error('Error changing password:', error);
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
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
};

