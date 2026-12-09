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

  async findOrderById(orderId) {
    return Order.findById(orderId).lean();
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

  async findTicketByOrder(orderId) {
    return Ticket.findOne({ orderId }).lean();
  }

  async saveIntent(orderId, data) {
    await Payment.updateOne({ orderId, status: 'pending' }, { $set: data });
  }

  async markPaymentPaid(orderId, session) {
    return Payment.findOneAndUpdate(
      { orderId, status: 'pending' },
      { $set: { status: 'paid' } },
      { new: true, session }
    ).lean();
  }

  async markOrderPaid(orderId, session) {
    await Order.updateOne({ _id: orderId, status: 'pending' }, { $set: { status: 'paid' } }, { session });
  }

  async issueTicket(orderId, session) {
    await Ticket.updateOne({ orderId, status: 'pending' }, { $set: { status: 'issued' } }, { session });
  }
}

module.exports = new CheckoutRepository();
