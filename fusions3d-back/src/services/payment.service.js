const repository = require('../repositories/checkout.repository');
const checkoutService = require('./checkout.service');
const stripeClient = require('../clients/stripe.client');
const { withTransaction } = require('../utils/transaction.util');
const { AppError } = require('../utils/app.error');

const CURRENCY = 'eur';

const toCents = (amount) => Math.round(amount * 100);

const toIntentResponse = (intent) => ({
  paymentIntentId: intent.id,
  status: intent.status,
  clientSecret: intent.status === 'succeeded' ? null : intent.client_secret
});

class PaymentService {
  /**
   * Crea el PaymentIntent del pedido o reutiliza el activo. Stripe deduplica por clave de
   * idempotencia, así que dos peticiones simultáneas (doble click, reintento) obtienen el mismo PI.
   * Solo se reemplaza un PI si Stripe lo ha cancelado; la clave cambia con `intentAttempts`.
   */
  async createIntent(userId, orderId) {
    const order = await this.findPendingOrder(userId, orderId);
    const payment = await this.findPayment(order._id);

    if (payment.stripePaymentIntentId) {
      const current = await stripeClient.retrievePaymentIntent(payment.stripePaymentIntentId);
      if (current.status !== 'canceled') {
        return toIntentResponse(current);
      }
    }

    const attempt = payment.stripePaymentIntentId
      ? (payment.intentAttempts ?? 0) + 1
      : (payment.intentAttempts ?? 0);
    const idempotencyKey = `pi-${order._id}-${attempt}`;

    const intent = await stripeClient.createPaymentIntent(
      {
        amount: toCents(order.amount),
        currency: CURRENCY,
        metadata: { orderId: String(order._id), paymentId: String(payment._id) }
      },
      idempotencyKey
    );

    await repository.saveIntent(order._id, {
      stripePaymentIntentId: intent.id,
      idempotencyKey,
      intentAttempts: attempt
    });

    return toIntentResponse(intent);
  }

  /**
   * Marca el pedido como pagado solo si Stripe confirma el PaymentIntent. Stripe no decide
   * estados: solo se consulta. Si el pedido ya está pagado, no vuelve a consultar Stripe.
   */
  async confirm(userId, orderId) {
    const order = await repository.findOrderByIdForUser(orderId, userId);
    if (!order) {
      throw new AppError('Pedido no encontrado', 404, 'ORDER_NOT_FOUND');
    }

    if (order.status === 'paid') {
      return checkoutService.getOrder(userId, orderId);
    }

    const payment = await this.findPayment(order._id);
    if (!payment.stripePaymentIntentId) {
      throw new AppError('El pedido no tiene un intento de pago', 409, 'PAYMENT_INTENT_MISSING');
    }

    const intent = await stripeClient.retrievePaymentIntent(payment.stripePaymentIntentId);
    this.assertIntentMatches(intent, order, payment);

    if (intent.status !== 'succeeded') {
      throw new AppError('El pago no se ha completado', 402, 'PAYMENT_NOT_COMPLETED');
    }

    await withTransaction(async (session) => {
      const paid = await repository.markPaymentPaid(order._id, session);
      if (!paid) {
        return;
      }

      await repository.markOrderPaid(order._id, session);
      await repository.issueTicket(order._id, session);
    });

    return checkoutService.getOrder(userId, orderId);
  }

  async findPendingOrder(userId, orderId) {
    const order = await repository.findOrderByIdForUser(orderId, userId);
    if (!order) {
      throw new AppError('Pedido no encontrado', 404, 'ORDER_NOT_FOUND');
    }
    if (order.status !== 'pending') {
      throw new AppError('El pedido no está pendiente de pago', 409, 'ORDER_NOT_PENDING');
    }
    return order;
  }

  async findPayment(orderId) {
    const payment = await repository.findPaymentByOrder(orderId);
    if (!payment) {
      throw new AppError('Pago no encontrado', 404, 'PAYMENT_NOT_FOUND');
    }
    return payment;
  }

  assertIntentMatches(intent, order, payment) {
    const matches =
      intent.id === payment.stripePaymentIntentId &&
      intent.metadata?.orderId === String(order._id) &&
      intent.amount === toCents(order.amount) &&
      intent.currency === CURRENCY;

    if (!matches) {
      throw new AppError('El intento de pago no coincide con el pedido', 409, 'PAYMENT_INTENT_MISMATCH');
    }
  }
}

module.exports = new PaymentService();
