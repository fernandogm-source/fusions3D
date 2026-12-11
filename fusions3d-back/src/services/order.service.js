const repository = require('../repositories/checkout.repository');
const User = require('../models/user.model');
const { FULFILLMENT_STATUSES } = require('../models/order.model');
const checkoutService = require('./checkout.service');
const paymentService = require('./payment.service');
const audit = require('./audit.service');
const { AppError } = require('../utils/app.error');
const { escapeRegex } = require('../utils/search.util');
const { buildSort, toPage, toSkipLimit } = require('../utils/pagination.util');

const { toOrderSummary } = checkoutService;

/** Siguiente estado de envío permitido para cada estado (no se puede saltar ni retroceder). */
const NEXT_FULFILLMENT = Object.fromEntries(
  FULFILLMENT_STATUSES.slice(0, -1).map((status, index) => [status, FULFILLMENT_STATUSES[index + 1]])
);

const FULFILLMENT_LABELS = {
  unfulfilled: 'Sin preparar',
  printing: 'Imprimiendo',
  shipped: 'Enviado',
  delivered: 'Entregado'
};

/** Pedidos de todos los clientes para el panel de administración. */
class OrderService {
  async list({ userId, search, code, status, fulfillmentStatus, from, to, minAmount, maxAmount, sort, dir, page, limit }) {
    const filter = {};
    const conditions = [];

    if (userId) filter.userId = userId;
    if (status) filter.status = status;
    if (fulfillmentStatus) filter.fulfillmentStatus = fulfillmentStatus;

    if (code) {
      filter.code = { $regex: escapeRegex(code), $options: 'i' };
    }

    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      const userIds = await User.find({ $or: [{ email: pattern }, { username: pattern }] })
        .limit(500)
        .distinct('_id');
      conditions.push({ $or: [{ code: pattern }, { userId: { $in: userIds } }] });
    }

    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = from;
      if (to) filter.createdAt.$lt = to;
    }

    if (minAmount !== undefined || maxAmount !== undefined) {
      filter.amount = {};
      if (minAmount !== undefined) filter.amount.$gte = minAmount;
      if (maxAmount !== undefined) filter.amount.$lte = maxAmount;
    }

    if (conditions.length > 0) filter.$and = conditions;

    const [orders, total] = await Promise.all([
      repository.findOrdersForAdmin(filter, { ...toSkipLimit(page, limit), sort: buildSort(sort, dir) }),
      repository.countOrdersForAdmin(filter)
    ]);

    const { items, totalPages } = toPage(orders.map(toOrderSummary), total, page, limit);
    return { orders: items, total, page, limit, totalPages };
  }

  async getById(orderId) {
    const order = await this.findOrFail(orderId);
    const detail = await checkoutService.buildOrderDetail(order, { admin: true });
    const user = await User.findById(order.userId).select('email username').lean();

    return {
      ...detail,
      user: user ? { id: String(user._id), email: user.email, username: user.username } : null,
      nextFulfillmentStatus: order.status === 'paid' ? NEXT_FULFILLMENT[order.fulfillmentStatus ?? 'unfulfilled'] ?? null : null
    };
  }

  /**
   * Avanza el envío al siguiente estado: sin preparar → imprimiendo → enviado → entregado.
   * Solo para pedidos pagados.
   */
  async advanceFulfillment(orderId, { status, trackingNumber, carrier, note }, adminId) {
    const order = await this.findOrFail(orderId);
    const current = order.fulfillmentStatus ?? 'unfulfilled';

    if (order.status !== 'paid') {
      throw new AppError('Solo se pueden preparar y enviar pedidos pagados', 409, 'ORDER_NOT_PAID');
    }

    if (NEXT_FULFILLMENT[current] !== status) {
      throw new AppError(
        `No se puede pasar de "${FULFILLMENT_LABELS[current]}" a "${FULFILLMENT_LABELS[status]}"`,
        409,
        'INVALID_FULFILLMENT_TRANSITION'
      );
    }

    const updated = await repository.advanceFulfillment(orderId, {
      from: current,
      to: status,
      by: adminId,
      note,
      trackingNumber,
      carrier
    });

    if (!updated) {
      throw new AppError('El pedido ha cambiado mientras tanto. Recarga y vuelve a intentarlo.', 409, 'ORDER_CHANGED');
    }

    await audit.record({
      action: 'order_fulfillment',
      entity: 'Order',
      entityId: orderId,
      before: { fulfillmentStatus: current, trackingNumber: order.trackingNumber ?? null, carrier: order.carrier ?? null },
      after: { fulfillmentStatus: status, trackingNumber: updated.trackingNumber, carrier: updated.carrier },
      entityLabel: order.code
    });

    return this.getById(orderId);
  }

  async cancel(orderId, { note } = {}, adminId) {
    const order = await paymentService.cancelByAdmin(orderId, adminId, note ?? null);

    await audit.record({
      action: 'order_cancel',
      entity: 'Order',
      entityId: orderId,
      before: { status: 'pending' },
      after: { status: 'cancelled', note: note ?? null },
      entityLabel: order.code
    });

    return this.getById(orderId);
  }

  async updateNotes(orderId, { adminNotes }) {
    const order = await this.findOrFail(orderId);
    await repository.updateNotes(orderId, adminNotes);

    await audit.record({
      action: 'order_notes',
      entity: 'Order',
      entityId: orderId,
      before: { adminNotes: order.adminNotes ?? '' },
      after: { adminNotes },
      entityLabel: order.code
    });

    return this.getById(orderId);
  }

  async findOrFail(orderId) {
    const order = await repository.findOrderById(orderId);
    if (!order) {
      throw new AppError('Pedido no encontrado', 404, 'ORDER_NOT_FOUND');
    }
    return order;
  }
}

module.exports = new OrderService();
module.exports.NEXT_FULFILLMENT = NEXT_FULFILLMENT;
