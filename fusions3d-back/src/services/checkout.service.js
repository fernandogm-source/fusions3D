const repository = require('../repositories/checkout.repository');
const cartRepository = require('../repositories/cart.repository');
const shopRepository = require('../repositories/shop.repository');
const cartService = require('./cart.service');
const { AppError } = require('../utils/app.error');

const roundCurrency = (value) => Math.round(value * 100) / 100;

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const toOrderSummary = (order) => ({
  id: String(order._id),
  code: order.code,
  amount: order.amount,
  status: order.status,
  createdAt: order.createdAt
});

class CheckoutService {
  /**
   * Convierte el carrito en un pedido pendiente de pago y lo vacía. Solo puede haber un pedido
   * pendiente por usuario. Se ejecuta con el bloqueo, la idempotencia y el control de versión del carrito.
   */
  async checkout(userId, idempotency) {
    return cartService.mutate(userId, idempotency, async (session) => {
      if (await repository.findPendingOrderByUser(userId, session)) {
        throw new AppError(
          'Ya tienes un pedido pendiente de pago. Complétalo desde Mis facturas.',
          409,
          'PENDING_ORDER_EXISTS'
        );
      }

      const { items, totalPrice } = await cartService.build(userId, session);

      if (items.length === 0) {
        throw new AppError('El carrito está vacío', 400, 'CART_EMPTY');
      }

      const amount = roundCurrency(totalPrice);

      const order = await repository.createOrder({ userId, amount, status: 'pending' }, session);
      const orderId = order._id;

      await repository.createOrderItems(
        items.map((item) => ({
          orderId,
          variantId: item.variantId,
          price: item.unitPrice,
          quantity: item.quantity
        })),
        session
      );
      await repository.createPayment({ orderId, amount, status: 'pending' }, session);
      await repository.createTicket({ orderId, amount, status: 'pending' }, session);

      await cartRepository.deleteAllByUser(userId, session);
      await cartService.sync(userId, session);

      return { order: toOrderSummary(order) };
    });
  }

  async listOrders(userId, { page, limit }) {
    const [orders, total] = await Promise.all([
      repository.findOrdersByUser(userId, { skip: (page - 1) * limit, limit }),
      repository.countOrdersByUser(userId)
    ]);

    return {
      orders: orders.map(toOrderSummary),
      total,
      page,
      limit
    };
  }

  async listOrdersForAdmin({ userId, code, from, to, page, limit }) {
    const filter = { userId };

    if (code) {
      filter.code = { $regex: escapeRegex(code), $options: 'i' };
    }

    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = from;
      if (to) filter.createdAt.$lt = to;
    }

    const [orders, total] = await Promise.all([
      repository.findOrdersForAdmin(filter, { skip: (page - 1) * limit, limit }),
      repository.countOrdersForAdmin(filter)
    ]);

    return {
      orders: orders.map(toOrderSummary),
      total,
      page,
      limit
    };
  }

  async getOrder(userId, orderId) {
    const order = await repository.findOrderByIdForUser(orderId, userId);

    if (!order) {
      throw new AppError('Pedido no encontrado', 404, 'ORDER_NOT_FOUND');
    }

    return this.buildOrderDetail(order);
  }

  async getOrderForAdmin(orderId) {
    const order = await repository.findOrderById(orderId);

    if (!order) {
      throw new AppError('Pedido no encontrado', 404, 'ORDER_NOT_FOUND');
    }

    return this.buildOrderDetail(order);
  }

  async buildOrderDetail(order) {
    const [items, payment, ticket] = await Promise.all([
      repository.findOrderItems(order._id),
      repository.findPaymentByOrder(order._id),
      repository.findTicketByOrder(order._id)
    ]);

    const printIds = [...new Set(
      items.map((item) => item.variantId?.printId?._id).filter(Boolean).map(String)
    )];
    const covers = await shopRepository.findPrintCovers(printIds);
    const coverByPrintId = new Map(covers.map((cover) => [String(cover.entityId), cover]));

    return {
      order: toOrderSummary(order),
      items: items.map((item) => {
        const print = item.variantId?.printId;
        const cover = print ? coverByPrintId.get(String(print._id)) : null;

        return {
          variantId: String(item.variantId?._id ?? item.variantId),
          printName: print?.name ?? null,
          color: item.variantId?.color ?? null,
          cover: cover ? { imageUrl: cover.imageUrl, altText: cover.altText } : null,
          price: item.price,
          quantity: item.quantity,
          totalPrice: roundCurrency(item.price * item.quantity)
        };
      }),
      payment: payment ? { id: String(payment._id), amount: payment.amount, status: payment.status } : null,
      ticket: ticket ? { id: String(ticket._id), amount: ticket.amount, status: ticket.status } : null
    };
  }
}

module.exports = new CheckoutService();
