const service = require('../services/payment.service');
const stripeClient = require('../clients/stripe.client');

const SUCCEEDED_EVENT = 'payment_intent.succeeded';

class StripeWebhookController {
  /** No autentica con JWT: Stripe firma el body con STRIPE_WEBHOOK_SECRET. */
  async receive(req, res, next) {
    try {
      const event = stripeClient.constructEvent(req.body, req.get('Stripe-Signature'));

      if (event.type !== SUCCEEDED_EVENT) {
        return res.status(200).json({
          success: true,
          data: { received: true, ignored: 'EVENT_NOT_HANDLED' }
        });
      }

      const result = await service.settleFromWebhook(event.data?.object);

      if (result.ignored === 'PAYMENT_INTENT_MISMATCH') {
        console.error('[stripe-webhook] El PaymentIntent no coincide con el pedido:', event.data?.object?.id);
      } else if (result.ignored) {
        console.warn('[stripe-webhook] Evento ignorado:', result.ignored);
      }

      return res.status(200).json({
        success: true,
        data: { received: true, ...result }
      });
    } catch (error) {
      return next(error);
    }
  }
}

module.exports = new StripeWebhookController();
