const Stripe = require('stripe');

const secretKey = process.env.STRIPE_SECRET_KEY;
if (!secretKey) {
  console.warn('[Stripe] STRIPE_SECRET_KEY is not set. Payment features will be disabled.');
}

const stripe = secretKey ? new Stripe(secretKey) : null;

/**
 * Create a PaymentIntent for the given amount (in cents).
 * @param {number} amountCents - Amount in cents (e.g. 1999 = $19.99)
 * @param {string} currency - e.g. 'cad' or 'usd'
 * @param {object} metadata - Optional metadata (e.g. customer_email)
 * @returns {{ clientSecret: string, paymentIntentId: string } | null}
 */
async function createPaymentIntent(amountCents, currency = 'cad', metadata = {}) {
  if (!stripe) {
    throw new Error('Stripe is not configured. Set STRIPE_SECRET_KEY in .env');
  }
  const paymentIntent = await stripe.paymentIntents.create({
    amount: Math.round(amountCents),
    currency: currency.toLowerCase(),
    automatic_payment_methods: { enabled: true },
    metadata: { ...metadata },
  });
  return {
    clientSecret: paymentIntent.client_secret,
    paymentIntentId: paymentIntent.id,
  };
}

/**
 * Retrieve a PaymentIntent and verify it is succeeded.
 * @param {string} paymentIntentId
 * @returns {{ succeeded: boolean, amount: number } | null}
 */
async function getPaymentIntentStatus(paymentIntentId) {
  if (!stripe) return null;
  const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
  return {
    succeeded: pi.status === 'succeeded',
    amount: pi.amount,
    status: pi.status,
  };
}

/**
 * Verify Stripe webhook signature (requires raw body).
 * @param {Buffer|string} payload - Raw body
 * @param {string} signature - Stripe-Signature header
 * @param {string} secret - Webhook signing secret
 */
function constructWebhookEvent(payload, signature, secret) {
  if (!stripe) {
    throw new Error('Stripe is not configured. Set STRIPE_SECRET_KEY in .env');
  }
  return stripe.webhooks.constructEvent(payload, signature, secret);
}

module.exports = {
  stripe,
  createPaymentIntent,
  getPaymentIntentStatus,
  constructWebhookEvent,
};
