const service = require('../services/payment.service');
const stripeClient = require('../clients/stripe.client');

/** Motivos que requieren que alguien lo revise (dinero cobrado que no se asigna al pedido...). */
const ALERT_REASONS = new Set(['PAYMENT_INTENT_MISMATCH', 'ORDER_CANCELLED', 'LIVEMODE_MISMATCH']);

/** Motivos normales (reintentos de Stripe, eventos que no usamos): no ensucian el log. */
const SILENT_REASONS = new Set(['EVENT_NOT_HANDLED', 'ALREADY_PAID']);

function logResult(event, result) {
  const objectId = event.data?.object?.id;
  const context = `${event.type} ${event.id} (${objectId})`;

  if (ALERT_REASONS.has(result.ignored)) {
    console.error(`[stripe-webhook] Revisar manualmente [${result.ignored}]: ${context}`);
  } else if (result.ignored && !SILENT_REASONS.has(result.ignored)) {
    console.warn(`[stripe-webhook] Evento ignorado [${result.ignored}]: ${context}`);
  }
}

class StripeWebhookController {
  /**
   * No autentica con JWT: Stripe firma el body con STRIPE_WEBHOOK_SECRET.
   * Responde 200 a todo lo que se ha procesado o ignorado a propósito; los errores
   * (BD caída, Stripe no disponible) devuelven 5xx para que Stripe reintente.
   */
  async receive(req, res, next) {
    try {
      const event = stripeClient.constructEvent(req.body, req.get('Stripe-Signature'));
      const result = await service.handleWebhookEvent(event);

      logResult(event, result);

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
