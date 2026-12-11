const repository = require('../repositories/checkout.repository');
const cartRepository = require('../repositories/cart.repository');
const shopRepository = require('../repositories/shop.repository');
const profileRepository = require('../repositories/profile.repository');
const PrintVariant = require('../models/printVariant.model');
const User = require('../models/user.model');
const cartService = require('./cart.service');
const couponService = require('./coupon.service');
const { AppError } = require('../utils/app.error');

const roundCurrency = (value) => Math.round(value * 100) / 100;

/** Resumen de un pedido para listados. `user` solo se incluye en el panel. */
const toOrderSummary = (order) => ({
  id: String(order._id),
  code: order.code,
  subtotal: order.subtotal ?? order.amount,
  discount: order.discount ?? 0,
  couponCode: order.couponCode ?? null,
  amount: order.amount,
  status: order.status,
  fulfillmentStatus: order.fulfillmentStatus ?? 'unfulfilled',
  trackingNumber: order.trackingNumber ?? null,
  carrier: order.carrier ?? null,
  createdAt: order.createdAt,
  ...(order.userId && typeof order.userId === 'object' && order.userId.email
    ? { user: { id: String(order.userId._id), email: order.userId.email, username: order.userId.username } }
    : {})
});

/** Texto de una línea de dirección para la factura. */
const formatAddress = (address) => [
  address.street,
  [address.postalCode, address.city].filter(Boolean).join(' '),
  address.state,
  address.country
].filter(Boolean).join(', ');

class CheckoutService {
  /**
   * Convierte el carrito en un pedido pendiente de pago y lo vacía. Solo puede haber un pedido
   * pendiente por usuario. Se ejecuta con el bloqueo, la idempotencia y el control de versión del carrito.
   * Exige una dirección de envío y admite un cupón (uno por pedido).
   */
  async checkout(userId, idempotency, { couponCode, addressId } = {}) {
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

      const { shippingAddress, email } = await this.resolveShipping(userId, addressId);
      const subtotal = roundCurrency(totalPrice);

      let coupon = null;
      let discount = 0;
      if (couponCode) {
        ({ coupon, discount } = await couponService.reserve(couponCode, userId, subtotal, session));
      }
      const amount = roundCurrency(subtotal - discount);

      const order = await repository.createOrder({
        userId,
        subtotal,
        discount,
        couponId: coupon?._id ?? null,
        couponCode: coupon?.code ?? null,
        amount,
        status: 'pending',
        shippingAddress,
        statusHistory: [{ type: 'payment', status: 'pending', at: new Date() }]
      }, session);
      const orderId = order._id;

      const costs = await PrintVariant.find({ _id: { $in: items.map((item) => item.variantId) } })
        .select('costPrice')
        .session(session)
        .lean();
      const costById = new Map(costs.map((variant) => [String(variant._id), variant.costPrice]));

      await repository.createOrderItems(
        items.map((item) => ({
          orderId,
          variantId: item.variantId,
          sku: item.sku,
          printName: item.printName,
          materialName: item.materialName,
          color: item.color,
          price: item.unitPrice,
          costPrice: costById.get(String(item.variantId)) ?? null,
          quantity: item.quantity
        })),
        session
      );

      if (coupon) {
        await couponService.recordRedemption({ couponId: coupon._id, userId, orderId, discount }, session);
      }

      await repository.createPayment({ orderId, amount, status: 'pending' }, session);
      await repository.createTicket({
        orderId,
        amount,
        status: 'pending',
        billing: { name: shippingAddress.name, email, address: formatAddress(shippingAddress) }
      }, session);

      await cartRepository.deleteAllByUser(userId, session);
      await cartService.sync(userId, session);

      return { order: toOrderSummary(order) };
    });
  }

  /**
   * Dirección de envío del pedido: la indicada o, si no se indica, la predeterminada del perfil
   * (o la primera). Sin direcciones no se puede comprar.
   */
  async resolveShipping(userId, addressId) {
    const [profile, user] = await Promise.all([
      profileRepository.findByUserId(userId),
      User.findById(userId).select('email').lean()
    ]);
    const addresses = profile?.addresses ?? [];

    let address;
    if (addressId) {
      address = addresses.find((entry) => String(entry._id) === addressId);
      if (!address) {
        throw new AppError('La dirección indicada no existe en tu perfil', 404, 'ADDRESS_NOT_FOUND');
      }
    } else {
      address = addresses.find((entry) => entry.isDefault) ?? addresses[0];
    }

    if (!address) {
      throw new AppError(
        'Añade una dirección de envío en tu perfil antes de finalizar la compra',
        422,
        'ADDRESS_REQUIRED'
      );
    }

    return {
      email: user?.email ?? null,
      shippingAddress: {
        name: profile.name,
        phone: profile.phone ?? null,
        street: address.street,
        city: address.city,
        state: address.state ?? '',
        postalCode: address.postalCode,
        country: address.country
      }
    };
  }

  /** Vista previa de un cupón sobre el carrito actual (no lo reserva). */
  async previewCoupon(userId, code) {
    const { items, totalPrice } = await cartService.build(userId);
    if (items.length === 0) {
      throw new AppError('El carrito está vacío', 400, 'CART_EMPTY');
    }

    return couponService.preview(code, userId, roundCurrency(totalPrice));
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

  async getOrder(userId, orderId) {
    const order = await repository.findOrderByIdForUser(orderId, userId);

    if (!order) {
      throw new AppError('Pedido no encontrado', 404, 'ORDER_NOT_FOUND');
    }

    return this.buildOrderDetail(order);
  }

  /** Detalle de un pedido. Con `admin` incluye las notas internas y quién hizo cada cambio. */
  async buildOrderDetail(order, { admin = false } = {}) {
    const [items, payment, ticket] = await Promise.all([
      repository.findOrderItems(order._id),
      repository.findPaymentByOrder(order._id),
      repository.findTicketByOrder(order._id)
    ]);

    const printIds = [...new Set(
      items.map((item) => item.variantId?.printId?._id).filter(Boolean).map(String)
    )];
    const covers = await shopRepository.findPrintCovers(printIds);
    const coverByPrintId = new Map();
    for (const cover of covers) {
      if (!coverByPrintId.has(String(cover.entityId))) coverByPrintId.set(String(cover.entityId), cover);
    }

    return {
      order: {
        ...toOrderSummary(order),
        shippingAddress: order.shippingAddress ?? null,
        statusHistory: (order.statusHistory ?? []).map((entry) => ({
          type: entry.type,
          status: entry.status,
          at: entry.at,
          note: entry.note ?? null,
          ...(admin ? { by: entry.by ? String(entry.by) : null } : {})
        })),
        ...(admin ? { adminNotes: order.adminNotes ?? '' } : {})
      },
      items: items.map((item) => this.toItemView(item, coverByPrintId)),
      payment: payment ? { id: String(payment._id), amount: payment.amount, status: payment.status } : null,
      ticket: ticket
        ? {
          id: String(ticket._id),
          amount: ticket.amount,
          status: ticket.status,
          number: ticket.number ?? null,
          issuedAt: ticket.issuedAt ?? null
        }
        : null
    };
  }

  /** Línea del pedido: usa la copia guardada al comprar y, en pedidos antiguos, la variante actual. */
  toItemView(item, coverByPrintId = new Map()) {
    const variant = item.variantId && typeof item.variantId === 'object' ? item.variantId : null;
    const print = variant?.printId;
    const cover = print ? coverByPrintId.get(String(print._id)) : null;

    return {
      variantId: String(variant?._id ?? item.variantId),
      sku: item.sku ?? variant?.sku ?? null,
      printName: item.printName ?? print?.name ?? null,
      materialName: item.materialName ?? variant?.materialId?.name ?? null,
      color: item.color ?? variant?.color ?? null,
      cover: cover ? { imageUrl: cover.imageUrl, altText: cover.altText } : null,
      price: item.price,
      quantity: item.quantity,
      totalPrice: roundCurrency(item.price * item.quantity)
    };
  }
}

module.exports = new CheckoutService();
module.exports.toOrderSummary = toOrderSummary;
module.exports.roundCurrency = roundCurrency;
