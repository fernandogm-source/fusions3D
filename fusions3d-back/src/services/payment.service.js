const mongoose = require('mongoose');
const repository = require('../repositories/checkout.repository');
const checkoutService = require('./checkout.service');
const couponService = require('./coupon.service');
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

    const saved = await repository.saveIntent(order._id, {
      stripePaymentIntentId: intent.id,
      idempotencyKey,
      intentAttempts: attempt
    });
    if (!saved) {
      throw new AppError('El pedido no está pendiente de pago', 409, 'ORDER_NOT_PENDING');
    }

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

    if (order.status === 'cancelled') {
      throw new AppError('El pedido está cancelado', 409, 'ORDER_CANCELLED');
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

    const status = await this.settle(order._id);
    if (status === 'cancelled') {
      throw new AppError('El pedido está cancelado', 409, 'ORDER_CANCELLED');
    }
    if (status !== 'paid') {
      throw new AppError('El pedido no está pendiente de pago', 409, 'ORDER_NOT_PENDING');
    }

    return checkoutService.getOrder(userId, orderId);
  }

  /**
   * Transición de pago a pedido pagado. La usan `confirm`, `cancel` y el webhook.
   * Primero se marca el pedido (solo si sigue `pending`); pago y ticket solo se tocan si el
   * pedido ha quedado pagado, así una cancelación concurrente no deja estados mezclados.
   * Es idempotente y repara estados parciales. Devuelve el estado final del pedido.
   */
  async settle(orderId) {
    return withTransaction(async (session) => {
      const updated = await repository.markOrderPaid(orderId, session);
      const status = updated
        ? 'paid'
        : (await repository.findOrderById(orderId, session))?.status ?? null;

      if (status !== 'paid') {
        return status;
      }

      await repository.markPaymentPaid(orderId, session);
      await repository.issueTicket(orderId, session);
      return 'paid';
    });
  }

  /**
   * Punto de entrada del webhook. Recibe un evento ya verificado y devuelve si se ha liquidado
   * (`settled`) o por qué se ignora (`ignored`), para que el controlador lo registre.
   */
  async handleWebhookEvent(event) {
    if (Boolean(event.livemode) !== stripeClient.isLiveMode()) {
      return { ignored: 'LIVEMODE_MISMATCH' };
    }

    if (event.type !== 'payment_intent.succeeded') {
      return { ignored: 'EVENT_NOT_HANDLED' };
    }

    return this.settleFromWebhook(event.data?.object);
  }

  /**
   * Cobro confirmado por Stripe vía webhook. La firma del evento ya autentica el cobro,
   * pero se comprueba que el PaymentIntent pertenece al pedido y coincide en importe y divisa.
   * Si el cobro no puede asignarse (pedido cancelado o importe distinto) no se toca el pedido:
   * se devuelve el motivo y el controlador lo registra como error para revisarlo.
   */
  async settleFromWebhook(intent) {
    if (!intent?.id) {
      return { ignored: 'PAYMENT_INTENT_UNKNOWN' };
    }

    const payment = await this.findPaymentForIntent(intent);
    if (!payment) {
      return { ignored: 'PAYMENT_INTENT_UNKNOWN' };
    }

    const order = await repository.findOrderById(payment.orderId);
    if (!order) {
      return { ignored: 'ORDER_NOT_FOUND' };
    }

    if (intent.status !== 'succeeded') {
      return { ignored: 'PAYMENT_NOT_COMPLETED' };
    }

    if (order.status === 'paid') {
      return { ignored: 'ALREADY_PAID' };
    }

    if (order.status === 'cancelled') {
      return { ignored: 'ORDER_CANCELLED' };
    }

    if (!this.intentMatches(intent, order, payment)) {
      return { ignored: 'PAYMENT_INTENT_MISMATCH' };
    }

    const status = await this.settle(order._id);
    if (status === 'paid') {
      return { settled: true };
    }

    // El pedido se canceló entre la lectura y la transacción.
    if (status === 'cancelled') {
      return { ignored: 'ORDER_CANCELLED' };
    }

    return { ignored: 'ORDER_NOT_PENDING' };
  }

  /**
   * Busca el pago de un PaymentIntent. Si no está asociado (p. ej. falló `saveIntent` tras crear
   * el PI en Stripe), lo recupera con los metadatos que se enviaron al crearlo y lo asocia.
   */
  async findPaymentForIntent(intent) {
    const payment = await repository.findPaymentByIntentId(intent.id);
    if (payment) return payment;

    const { paymentId, orderId } = intent.metadata ?? {};
    if (!mongoose.isValidObjectId(paymentId)) return null;

    const candidate = await repository.findPaymentById(paymentId);
    if (!candidate || String(candidate.orderId) !== orderId) return null;

    // Si el pago ya tiene otro PI, no se reasigna: lo revisa una persona.
    if (candidate.stripePaymentIntentId) return null;

    return repository.attachIntentIfMissing(candidate._id, intent.id);
  }

  /**
   * Cancela un pedido pendiente del usuario. Si existe un PaymentIntent se cancela antes en Stripe,
   * para que ya no se pueda cobrar. Si Stripe ya lo cobró (el webhook aún no llegó), el pedido se
   * marca como pagado en lugar de cancelarse.
   */
  async cancel(userId, orderId) {
    const order = await this.findPendingOrder(userId, orderId);
    await this.cancelPendingOrder(order);
    return checkoutService.getOrder(userId, orderId);
  }

  /**
   * Cancelación desde el panel. Solo pedidos pendientes de pago: como no hay reembolsos,
   * un pedido ya pagado no se puede cancelar.
   */
  async cancelByAdmin(orderId, adminId, note = null) {
    const order = await repository.findOrderById(orderId);
    if (!order) {
      throw new AppError('Pedido no encontrado', 404, 'ORDER_NOT_FOUND');
    }
    if (order.status !== 'pending') {
      throw new AppError(
        order.status === 'paid'
          ? 'El pedido ya está pagado y no se puede cancelar'
          : 'El pedido no está pendiente de pago',
        409,
        order.status === 'paid' ? 'ORDER_ALREADY_PAID' : 'ORDER_NOT_PENDING'
      );
    }

    await this.cancelPendingOrder(order, { by: adminId, note });
    return order;
  }

  async cancelPendingOrder(order, { by = null, note = null } = {}) {
    const payment = await this.findPayment(order._id);

    if (payment.stripePaymentIntentId) {
      const intent = await stripeClient.retrievePaymentIntent(payment.stripePaymentIntentId);

      if (intent.status === 'succeeded') {
        this.assertIntentMatches(intent, order, payment);
        const status = await this.settle(order._id);
        if (status !== 'paid') {
          throw new AppError('El pedido no está pendiente de pago', 409, 'ORDER_NOT_PENDING');
        }
        throw new AppError('El pedido ya está pagado y no se puede cancelar', 409, 'ORDER_ALREADY_PAID');
      }

      if (intent.status === 'processing') {
        throw new AppError('El pago se está procesando; inténtalo de nuevo en unos minutos', 409, 'PAYMENT_PROCESSING');
      }

      if (intent.status !== 'canceled') {
        await stripeClient.cancelPaymentIntent(intent.id);
      }
    }

    const cancelled = await withTransaction(async (session) => {
      const updated = await repository.markOrderCancelled(order._id, session, { by, note });
      if (!updated) return null;

      await repository.markPaymentCancelled(order._id, session);
      await repository.cancelTicket(order._id, session);
      await couponService.release(order._id, session);
      return updated;
    });

    if (!cancelled) {
      throw new AppError('El pedido no está pendiente de pago', 409, 'ORDER_NOT_PENDING');
    }

    return cancelled;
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

  intentMatches(intent, order, payment) {
    return (
      intent.id === payment.stripePaymentIntentId &&
      intent.metadata?.orderId === String(order._id) &&
      intent.amount === toCents(order.amount) &&
      intent.amount === toCents(payment.amount) &&
      intent.currency === CURRENCY
    );
  }

  assertIntentMatches(intent, order, payment) {
    if (!this.intentMatches(intent, order, payment)) {
      throw new AppError('El intento de pago no coincide con el pedido', 409, 'PAYMENT_INTENT_MISMATCH');
    }
  }
}

module.exports = new PaymentService();
