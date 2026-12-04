const Stripe = require('stripe');
const { AppError } = require('../utils/app.error');

let stripe;

function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new AppError('Stripe no está configurado', 500, 'PAYMENT_NOT_CONFIGURED');
  }

  stripe ??= new Stripe(process.env.STRIPE_SECRET_KEY);
  return stripe;
}

class StripeClient {
  async createPaymentIntent({ amount, currency, metadata }, idempotencyKey) {
    return getStripe().paymentIntents.create(
      { amount, currency, metadata, automatic_payment_methods: { enabled: true } },
      { idempotencyKey }
    );
  }

  async retrievePaymentIntent(paymentIntentId) {
    return getStripe().paymentIntents.retrieve(paymentIntentId);
  }
}

module.exports = new StripeClient();
