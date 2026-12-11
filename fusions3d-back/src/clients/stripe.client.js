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

  async cancelPaymentIntent(paymentIntentId) {
    return getStripe().paymentIntents.cancel(paymentIntentId);
  }

  /** true si la clave configurada es de producción (sk_live_ / rk_live_). */
  isLiveMode() {
    return /^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY ?? '');
  }

  getWebhookSecret() {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;

    if (!secret) {
      throw new AppError('Webhook de Stripe no está configurado', 503, 'WEBHOOK_NOT_CONFIGURED');
    }

    return secret;
  }

  /**
   * Verifica la firma sobre el body crudo. El SDK descarta firmas con timestamp antiguo.
   * Usa la utilidad estática: verificar la firma no necesita STRIPE_SECRET_KEY.
   */
  constructEvent(payload, signature) {
    const secret = this.getWebhookSecret();

    try {
      return Stripe.webhooks.constructEvent(payload, signature, secret);
    } catch (error) {
      console.warn('[stripe-webhook] Evento rechazado:', error.message);
      throw new AppError('Firma del webhook no válida', 400, 'WEBHOOK_INVALID_SIGNATURE');
    }
  }
}

module.exports = new StripeClient();
