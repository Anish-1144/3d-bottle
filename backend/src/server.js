const app = require('./app');
const connectDB = require('./config/db');
const { checkAbandonedCarts } = require('./jobs/cartAbandonment.job');
require('dotenv').config();

const PORT = process.env.PORT || 5000;

// Log environment configuration
console.log('\n=== Server Configuration ===');
console.log('PORT:', PORT);
console.log('NODE_ENV:', process.env.NODE_ENV || 'development');
console.log('MONGODB_URL_DEVELOPMENT:', process.env.MONGODB_URL_DEVELOPMENT ? '✅ Set' : '❌ Not set');
console.log('JWT_SECRET:', process.env.JWT_SECRET ? '✅ Set' : '❌ Not set');
console.log('SMTP_HOST:', process.env.SMTP_HOST || '❌ Not set');
console.log('SMTP_USER:', process.env.SMTP_USER ? '✅ Set' : '❌ Not set');
console.log('SMTP_PASS:', process.env.SMTP_PASS ? '✅ Set' : '❌ Not set');
console.log('--- SmartT API Configuration ---');
console.log('SMARTT_API_KEY:', process.env.SMARTT_API_KEY ? '✅ Set' : '❌ Not set');
console.log('SMARTT_API_URL (from .env):', process.env.SMARTT_API_URL || 'Not set (using default)');
// Calculate final URL (same logic as controller)
const getFinalSmartTUrl = () => {
  if (process.env.SMARTT_API_URL) {
    const url = process.env.SMARTT_API_URL;
    return url.endsWith('/api/carrierapi') ? url : `${url}/api/carrierapi`;
  }
  return 'https://api.sandbox.smarttshipping.ca/api/carrierapi';
};
console.log('Final SmartT URL:', getFinalSmartTUrl());
console.log('===========================\n');

// Connect to database first, then start server
const startServer = async () => {
  try {
    await connectDB();
    
    app.listen(PORT, () => {
      console.log(`\n🚀 Server running on port ${PORT}`);
      console.log(`📡 API available at: http://localhost:${PORT}/api`);
      console.log(`🏥 Health check: http://localhost:${PORT}/api/health\n`);
    });

    // Start cart abandonment email job (runs every hour)
    console.log('📧 Starting cart abandonment email job...');
    setInterval(async () => {
      await checkAbandonedCarts();
    }, 60 * 60 * 1000); // Run every hour

    // Run immediately on startup (optional - for testing)
    // await checkAbandonedCarts();
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();

