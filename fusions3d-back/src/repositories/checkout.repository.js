const Order = require('../models/order.model');
const OrderItem = require('../models/order-item.model');
const Payment = require('../models/payment.model');
const Ticket = require('../models/ticket.model');

class CheckoutRepository {
  async createOrder(data, session) {
    const [order] = await Order.create([data], { session });
    return order.toObject();
  }

  async createOrderItems(items, session) {
    await OrderItem.insertMany(items, { session });
  }

  async createPayment(data, session) {
    await Payment.create([data], { session });
  }

  async createTicket(data, session) {
    await Ticket.create([data], { session });
  }

  async countOrdersByUser(userId) {
    return Order.countDocuments({ userId });
  }

  async findOrdersByUser(userId, { skip, limit }) {
    return Order.find({ userId })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .select('code amount status createdAt')
      .lean();
  }

  async findOrderByIdForUser(orderId, userId) {
    return Order.findOne({ _id: orderId, userId }).lean();
  }

  async findOrderById(orderId, session = null) {
    return Order.findById(orderId).session(session).lean();
  }

  async findPendingOrderByUser(userId, session) {
    return Order.findOne({ userId, status: 'pending' }).session(session).lean();
  }


  async countOrdersForAdmin(filter) {
    return Order.countDocuments(filter);
  }

  async findOrdersForAdmin(filter, { skip, limit }) {
    return Order.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .select('code amount status createdAt')
      .lean();
  }

  async findOrderItems(orderId) {
    return OrderItem.find({ orderId })
      .populate({
        path: 'variantId',
        select: 'color printId',
        populate: { path: 'printId', select: 'name' }
      })
      .lean();
  }

  async findPaymentByOrder(orderId) {
    return Payment.findOne({ orderId }).lean();
  }

  async findPaymentByIntentId(paymentIntentId) {
    return Payment.findOne({ stripePaymentIntentId: paymentIntentId }).lean();
  }

  async findPaymentById(paymentId) {
    return Payment.findById(paymentId).lean();
  }

  async findTicketByOrder(orderId) {
    return Ticket.findOne({ orderId }).lean();
  }

  /** Devuelve false si el pago ya no está pendiente y no se ha guardado nada. */
  async saveIntent(orderId, data) {
    const result = await Payment.updateOne({ orderId, status: 'pending' }, { $set: data });
    return result.matchedCount === 1;
  }

  /** Asocia un PaymentIntent a un pago que aún no tenía ninguno (recuperación desde el webhook). */
  async attachIntentIfMissing(paymentId, paymentIntentId) {
    return Payment.findOneAndUpdate(
      { _id: paymentId, status: 'pending', stripePaymentIntentId: { $exists: false } },
      { $set: { stripePaymentIntentId: paymentIntentId } },
      { new: true }
    ).lean();
  }

  async markPaymentPaid(orderId, session) {
    return Payment.findOneAndUpdate(
      { orderId, status: 'pending' },
      { $set: { status: 'paid' } },
      { new: true, session }
    ).lean();
  }

  /** Devuelve true solo si el pedido estaba pendiente y ha pasado a pagado. */
  async markOrderPaid(orderId, session) {
    const result = await Order.updateOne({ _id: orderId, status: 'pending' }, { $set: { status: 'paid' } }, { session });
    return result.modifiedCount === 1;
  }

  async issueTicket(orderId, session) {
    await Ticket.updateOne({ orderId, status: 'pending' }, { $set: { status: 'issued' } }, { session });
  }

  /** Cancela el pedido solo si sigue pendiente. Devuelve null si ya cambió de estado. */
  async markOrderCancelled(orderId, session) {
    return Order.findOneAndUpdate(
      { _id: orderId, status: 'pending' },
      { $set: { status: 'cancelled' } },
      { new: true, session }
    ).lean();
  }

  async markPaymentCancelled(orderId, session) {
    await Payment.updateOne({ orderId, status: 'pending' }, { $set: { status: 'cancelled' } }, { session });
  }

  async cancelTicket(orderId, session) {
    await Ticket.updateOne({ orderId, status: 'pending' }, { $set: { status: 'cancelled' } }, { session });
  }
}

module.exports = new CheckoutRepository();
