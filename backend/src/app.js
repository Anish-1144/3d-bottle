const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const connectDB = require('./config/db');

// Import routes
const designRoutes = require('./routes/design.route');
const orderRoutes = require('./routes/order.route');
const adminRoutes = require('./routes/admin.route');
const authRoutes = require('./routes/auth.route');
const cartRoutes = require('./routes/cart.route');
const shippingRoutes = require('./routes/shipping.route');
const paymentRoutes = require('./routes/payment.route');
const couponRoutes = require('./routes/coupon.route');
const pricingRoutes = require('./routes/pricing.route');
const checkoutRoutes = require('./routes/checkout.route');
const stripeWebhookRoutes = require('./routes/stripeWebhook.route');

const app = express();

// Stripe webhooks require raw body — must be before express.json()
app.use('/api/webhooks/stripe', express.raw({ type: 'application/json' }), stripeWebhookRoutes);

// CORS: browser sends Origin of the *page* (frontend), not the API URL. Add extra origins via
// CORS_ORIGINS="https://your-frontend.ngrok-free.app,https://..." in .env
const defaultCorsOrigins = [
  'https://design.emeraldwater.ca',
  'http://localhost:3001',
  'http://localhost:3000',
  'https://www.emeraldwater.ca',
  'http://localhost:5000',
  'https://api.emeraldwater.ca',
];

const extraOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const staticCorsOrigins = [...new Set([...defaultCorsOrigins, ...extraOrigins])];

const allowNgrokDev =
  process.env.CORS_ALLOW_NGROK === 'true' || process.env.NODE_ENV !== 'production';

function isNgrokBrowserOrigin(origin) {
  try {
    const { hostname, protocol } = new URL(origin);
    if (protocol !== 'https:') return false;
    return (
      hostname.endsWith('.ngrok-free.app') ||
      hostname.endsWith('.ngrok.io') ||
      hostname.endsWith('.ngrok.app')
    );
  } catch {
    return false;
  }
}

// Middleware
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        return callback(null, true);
      }
      if (staticCorsOrigins.includes(origin)) {
        return callback(null, true);
      }
      if (allowNgrokDev && isNgrokBrowserOrigin(origin)) {
        return callback(null, true);
      }
      console.warn('[CORS] Blocked origin:', origin);
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Accept',
      'ngrok-skip-browser-warning',
    ],
    credentials: true,
  }),
);


app.use(morgan('dev'));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Database connection check middleware (optional - can be added to specific routes if needed)
// const { checkDBConnection } = require('./middleware/db.middleware');

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/designs', designRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/shipping', shippingRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/coupons', couponRoutes);
app.use('/api/pricing', pricingRoutes);
app.use('/api/checkout', checkoutRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'Server 0.01 is running' });
});

module.exports = app;

