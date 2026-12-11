const Order = require('../models/order.model');
const OrderItem = require('../models/order-item.model');
const Payment = require('../models/payment.model');
const Ticket = require('../models/ticket.model');
const Counter = require('../models/counter.model');
require('../models/print.model');
require('../models/material.model');
require('../models/printVariant.model');
require('../models/user.model');

const yearFormatter = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Madrid', year: 'numeric' });

const ORDER_SUMMARY_FIELDS =
  'userId code subtotal discount couponCode amount status fulfillmentStatus trackingNumber carrier createdAt';

const historyEntry = (type, status, by = null, note = null) => ({ type, status, at: new Date(), by, note });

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
      .select(ORDER_SUMMARY_FIELDS)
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

  async findOrdersForAdmin(filter, { skip, limit, sort = { createdAt: -1, _id: -1 } }) {
    return Order.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .select(ORDER_SUMMARY_FIELDS)
      .populate({ path: 'userId', select: 'email username' })
      .lean();
  }

  async findOrderItems(orderId) {
    return OrderItem.find({ orderId })
      .populate({
        path: 'variantId',
        select: 'sku color printId materialId',
        populate: [
          { path: 'printId', select: 'name' },
          { path: 'materialId', select: 'name' }
        ]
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
    const result = await Order.updateOne(
      { _id: orderId, status: 'pending' },
      { $set: { status: 'paid' }, $push: { statusHistory: historyEntry('payment', 'paid') } },
      { session }
    );
    return result.modifiedCount === 1;
  }

  /**
   * Emite la factura: pasa a `issued` y recibe el siguiente número correlativo del año.
   * El contador se incrementa en la misma transacción que el pago, así que no quedan huecos
   * ni duplicados aunque el webhook y la confirmación lleguen a la vez.
   * Si la factura ya estaba emitida no hace nada (idempotente).
   */
  async issueTicket(orderId, session) {
    const ticket = await Ticket.findOne({ orderId, status: 'pending' }).session(session).lean();
    if (!ticket) return null;

    const issuedAt = new Date();
    const number = await this.nextInvoiceNumber(issuedAt, session);

    return Ticket.findOneAndUpdate(
      { _id: ticket._id, status: 'pending' },
      { $set: { status: 'issued', number, issuedAt } },
      { new: true, session }
    ).lean();
  }

  async nextInvoiceNumber(date, session) {
    const year = yearFormatter.format(date);
    const counter = await Counter.findOneAndUpdate(
      { _id: `invoice-${year}` },
      { $inc: { seq: 1 } },
      { new: true, upsert: true, session }
    ).lean();

    return `F${year}-${String(counter.seq).padStart(6, '0')}`;
  }

  /** Cancela el pedido solo si sigue pendiente. Devuelve null si ya cambió de estado. */
  async markOrderCancelled(orderId, session, { by = null, note = null } = {}) {
    return Order.findOneAndUpdate(
      { _id: orderId, status: 'pending' },
      { $set: { status: 'cancelled' }, $push: { statusHistory: historyEntry('payment', 'cancelled', by, note) } },
      { new: true, session }
    ).lean();
  }

  async markPaymentCancelled(orderId, session) {
    await Payment.updateOne({ orderId, status: 'pending' }, { $set: { status: 'cancelled' } }, { session });
  }

  async cancelTicket(orderId, session) {
    await Ticket.updateOne({ orderId, status: 'pending' }, { $set: { status: 'cancelled' } }, { session });
  }

  /**
   * Avanza el estado de envío solo si el pedido está pagado y sigue en el estado esperado
   * (dos admins a la vez no pueden saltarse un paso). Devuelve null si no se ha podido.
   */
  async advanceFulfillment(orderId, { from, to, by, note, trackingNumber, carrier }) {
    const set = { fulfillmentStatus: to };
    if (trackingNumber !== undefined) set.trackingNumber = trackingNumber || null;
    if (carrier !== undefined) set.carrier = carrier || null;

    return Order.findOneAndUpdate(
      { _id: orderId, status: 'paid', fulfillmentStatus: from },
      { $set: set, $push: { statusHistory: historyEntry('fulfillment', to, by, note ?? null) } },
      { new: true }
    ).lean();
  }

  async updateNotes(orderId, adminNotes) {
    return Order.findByIdAndUpdate(orderId, { $set: { adminNotes } }, { new: true, runValidators: true }).lean();
  }
}

module.exports = new CheckoutRepository();
