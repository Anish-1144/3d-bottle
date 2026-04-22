/**
 * Seed the first admin from .env (ADMIN_EMAIL, ADMIN_PASSWORD).
 * Only runs if no admin exists. Use for first-time setup or migration from env-based auth.
 *
 * Usage: node scripts/seed-admin.js
 * Or:    npm run seed-admin
 */
require('dotenv').config();
const mongoose = require('mongoose');
const path = require('path');

const mongoURI = process.env.MONGODB_URL_DEVELOPMENT || process.env.MONGODB_URI || 'mongodb://localhost:27017/bottle-ecommerce';

async function seedAdmin() {
  try {
    await mongoose.connect(mongoURI);
    const Admin = require(path.join(__dirname, '../src/models/Admin.model.js'));
    const count = await Admin.countDocuments();
    if (count > 0) {
      console.log('Admin(s) already exist. Skipping seed.');
      await mongoose.connection.close();
      process.exit(0);
      return;
    }
    const email = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;
    if (!email || !password) {
      console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD in .env to seed the first admin.');
      await mongoose.connection.close();
      process.exit(1);
    }
    const admin = new Admin({ email: email.trim().toLowerCase(), password, name: '' });
    await admin.save();
    console.log('First admin created for:', email);
    await mongoose.connection.close();
    process.exit(0);
  } catch (err) {
    console.error('Seed failed:', err.message);
    await mongoose.connection.close().catch(() => {});
    process.exit(1);
  }
}

seedAdmin();
