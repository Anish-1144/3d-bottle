const { createPaymentIntent } = require('../services/stripe.service');

/**
 * POST /api/payment/create-payment-intent
 * Body: { amount: number (in cents), currency?: string, metadata?: object }
 * Returns: { clientSecret, paymentIntentId }
 */
const createPaymentIntentHandler = async (req, res) => {
  try {
    const { amount, currency = 'cad', metadata = {}, pendingCheckoutId } = req.body;
    if (amount == null || amount < 50) {
      return res.status(400).json({ message: 'Invalid amount. Minimum 50 cents.' });
    }
    const mergedMeta = { ...metadata };
    if (pendingCheckoutId) {
      mergedMeta.pending_checkout_id = String(pendingCheckoutId);
    }
    const result = await createPaymentIntent(Math.round(amount), currency, mergedMeta);
    res.json(result);
  } catch (error) {
    console.error('[Payment] create-payment-intent error:', error);
    res.status(500).json({
      message: error.message || 'Failed to create payment intent',
    });
  }
};

module.exports = { createPaymentIntentHandler };
