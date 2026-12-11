const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

process.env.JWT_SECRET ??= 'test-access-secret-with-at-least-32-bytes!!';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-with-at-least-32-bytes!';

const app = require('../../src/app');
const stripeClient = require('../../src/clients/stripe.client');
const paymentService = require('../../src/services/payment.service');
const { signAccessToken } = require('../../src/utils/jwt.util');
const AuditLog = require('../../src/models/audit-log.model');
const Cart = require('../../src/models/cart.model');
const CartItem = require('../../src/models/cart-item.model');
const Category = require('../../src/models/category.model');
const Counter = require('../../src/models/counter.model');
const Coupon = require('../../src/models/coupon.model');
const CouponRedemption = require('../../src/models/coupon-redemption.model');
const IdempotencyKey = require('../../src/models/idempotency-key.model');
const Material = require('../../src/models/material.model');
const Order = require('../../src/models/order.model');
const OrderItem = require('../../src/models/order-item.model');
const Payment = require('../../src/models/payment.model');
const Print = require('../../src/models/print.model');
const PrintVariant = require('../../src/models/printVariant.model');
const Profile = require('../../src/models/profile.model');
const Role = require('../../src/models/role.model');
const Ticket = require('../../src/models/ticket.model');
const User = require('../../src/models/user.model');

let mongod;
let server;
let baseUrl;
let tokenAdmin;
let tokenAna;
let tokenLuis;
let tokenSinDireccion;
let variant;
let originals;

async function request(method, path, accessToken, body) {
  const headers = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (body) headers['Content-Type'] = 'application/json';
  if (method === 'POST' && (path === '/api/checkout' || path.startsWith('/api/cart'))) headers['Idempotency-Key'] = randomUUID();

  const response = await fetch(`${baseUrl}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const contentType = response.headers.get('content-type') ?? '';
  return {
    status: response.status,
    headers: response.headers,
    body: contentType.includes('application/json') ? await response.json() : Buffer.from(await response.arrayBuffer())
  };
}

async function fillCart(token, quantity = 1) {
  for (let i = 0; i < quantity; i++) {
    await request('POST', '/api/cart/items', token, { variantId: String(variant._id) });
  }
}

async function checkout(token, body, quantity = 2) {
  await fillCart(token, quantity);
  return request('POST', '/api/checkout', token, body);
}

/** Marca el pedido como pagado por el mismo camino que la confirmación y el webhook. */
async function pay(orderId) {
  return paymentService.settle(orderId);
}

beforeEach(async () => {
  await Promise.all([
    CartItem.deleteMany({}), Cart.deleteMany({}), Order.deleteMany({}), OrderItem.deleteMany({}),
    Payment.deleteMany({}), Ticket.deleteMany({}), IdempotencyKey.deleteMany({}), Coupon.deleteMany({}),
    CouponRedemption.deleteMany({}), Counter.deleteMany({}), AuditLog.deleteMany({})
  ]);
});

before(async () => {
  mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongod.getUri('fusions3d-orders-coupons-test'));
  await Promise.all([
    User.createIndexes(), Order.createIndexes(), Payment.createIndexes(), Ticket.createIndexes(), Cart.createIndexes(),
    CartItem.createIndexes(), IdempotencyKey.createIndexes(), Coupon.createIndexes(), CouponRedemption.createIndexes(),
    PrintVariant.createIndexes(), Counter.createIndexes()
  ]);

  const category = await Category.create({ name: 'Hogar', slug: 'hogar', status: 'published' });
  const material = await Material.create({ name: 'PLA', slug: 'pla' });
  const print = await Print.create({ name: 'Soporte', slug: 'soporte', description: 'Soporte', categoryId: category._id, status: 'published' });
  variant = await PrintVariant.create({
    printId: print._id, materialId: material._id, sku: 'SOP-A', slug: 'soporte-pla-negro', color: 'Negro',
    salePrice: 10, costPrice: 4, printTime: 60
  });

  const adminRole = await Role.create({ name: 'ADMIN' });
  const userRole = await Role.create({ name: 'USER' });
  const admin = await User.create({ email: 'admin@test.com', username: 'admin', passwordHash: 'hash', role: adminRole._id });
  const ana = await User.create({ email: 'ana@test.com', username: 'ana', passwordHash: 'hash', role: userRole._id });
  const luis = await User.create({ email: 'luis@test.com', username: 'luis', passwordHash: 'hash', role: userRole._id });
  const sinDireccion = await User.create({ email: 'nadie@test.com', username: 'nadie', passwordHash: 'hash', role: userRole._id });

  const address = { street: 'Calle Mayor 1', city: 'Valencia', postalCode: '46001', country: 'España' };
  await Profile.create([
    { userId: ana._id, name: 'Ana López', phone: '600000000', addresses: [{ ...address, street: 'Otra 2' }, { ...address, isDefault: true }] },
    { userId: luis._id, name: 'Luis', addresses: [address] },
    { userId: sinDireccion._id, name: 'Nadie' }
  ]);

  tokenAdmin = signAccessToken(admin._id, adminRole._id).token;
  tokenAna = signAccessToken(ana._id, userRole._id).token;
  tokenLuis = signAccessToken(luis._id, userRole._id).token;
  tokenSinDireccion = signAccessToken(sinDireccion._id, userRole._id).token;

  // Sin PaymentIntent no se llama a Stripe; por si acaso, se bloquea cualquier llamada real.
  originals = { ...stripeClient };
  stripeClient.retrievePaymentIntent = async () => { throw new Error('Stripe no disponible en tests'); };
  stripeClient.cancelPaymentIntent = async () => { throw new Error('Stripe no disponible en tests'); };

  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  Object.assign(stripeClient, originals);
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

// --- Dirección obligatoria ---

test('sin dirección en el perfil no se puede finalizar la compra', async () => {
  const { status, body } = await checkout(tokenSinDireccion);
  assert.equal(status, 422);
  assert.equal(body.error.code, 'ADDRESS_REQUIRED');
  assert.equal(await Order.countDocuments({}), 0);
  assert.equal(await CartItem.countDocuments({}), 1);
});

test('el pedido guarda una copia de la dirección predeterminada y los datos de facturación', async () => {
  const { status, body } = await checkout(tokenAna);
  assert.equal(status, 201);

  const order = await Order.findById(body.data.order.id).lean();
  assert.equal(order.shippingAddress.street, 'Calle Mayor 1');
  assert.equal(order.shippingAddress.name, 'Ana López');
  assert.equal(order.shippingAddress.phone, '600000000');
  assert.equal(order.subtotal, 20);
  assert.equal(order.statusHistory[0].status, 'pending');

  const [item] = await OrderItem.find({ orderId: order._id }).lean();
  assert.equal(item.sku, 'SOP-A');
  assert.equal(item.costPrice, 4);

  const ticket = await Ticket.findOne({ orderId: order._id }).lean();
  assert.equal(ticket.billing.email, 'ana@test.com');
  assert.match(ticket.billing.address, /Calle Mayor 1/);
});

test('se puede elegir otra dirección del perfil, pero no una ajena', async () => {
  const profile = await Profile.findOne({ name: 'Ana López' }).lean();
  const other = profile.addresses.find((address) => !address.isDefault);

  const ok = await checkout(tokenAna, { addressId: String(other._id) });
  assert.equal(ok.status, 201);
  assert.equal((await Order.findById(ok.body.data.order.id)).shippingAddress.street, 'Otra 2');

  const wrong = await checkout(tokenLuis, { addressId: String(other._id) });
  assert.equal(wrong.status, 404);
  assert.equal(wrong.body.error.code, 'ADDRESS_NOT_FOUND');
});

// --- Cupones ---

test('el admin crea cupones y no se repiten códigos', async () => {
  const created = await request('POST', '/api/coupons', tokenAdmin, { code: 'verano10', type: 'percent', value: 10 });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.code, 'VERANO10');
  assert.equal(created.body.data.state, 'active');

  const duplicated = await request('POST', '/api/coupons', tokenAdmin, { code: 'VERANO10', type: 'fixed', value: 5 });
  assert.equal(duplicated.status, 409);

  const tooMuch = await request('POST', '/api/coupons', tokenAdmin, { code: 'MAL', type: 'percent', value: 150 });
  assert.equal(tooMuch.status, 400);

  const customer = await request('POST', '/api/coupons', tokenAna, { code: 'YOYO', type: 'fixed', value: 5 });
  assert.equal(customer.status, 403);
});

test('la vista previa calcula el descuento sin reservar el cupón', async () => {
  await Coupon.create({ code: 'MENOS5', type: 'fixed', value: 5 });
  await fillCart(tokenAna, 2);

  const { status, body } = await request('POST', '/api/checkout/coupon/preview', tokenAna, { code: 'menos5' });
  assert.equal(status, 200);
  assert.deepEqual([body.data.subtotal, body.data.discount, body.data.total], [20, 5, 15]);
  assert.equal((await Coupon.findOne({ code: 'MENOS5' })).usesCount, 0);
});

test('el checkout aplica el cupón con tope, registra el uso y cobra el total con descuento', async () => {
  await Coupon.create({ code: 'MITAD', type: 'percent', value: 50, maxDiscount: 8 });

  const { status, body } = await checkout(tokenAna, { couponCode: 'MITAD' });
  assert.equal(status, 201);
  assert.equal(body.data.order.subtotal, 20);
  assert.equal(body.data.order.discount, 8);
  assert.equal(body.data.order.amount, 12);
  assert.equal(body.data.order.couponCode, 'MITAD');

  const payment = await Payment.findOne({ orderId: body.data.order.id }).lean();
  assert.equal(payment.amount, 12);
  assert.equal((await Coupon.findOne({ code: 'MITAD' })).usesCount, 1);
  assert.equal(await CouponRedemption.countDocuments({ status: 'active' }), 1);
});

test('un cupón no válido no crea el pedido ni consume el carrito', async () => {
  await Coupon.create([
    { code: 'CADUCADO', type: 'fixed', value: 5, expiresAt: new Date(Date.now() - 1000) },
    { code: 'MINIMO', type: 'fixed', value: 5, minOrderAmount: 100 },
    { code: 'FUTURO', type: 'fixed', value: 5, startsAt: new Date(Date.now() + 86_400_000) },
    { code: 'TODO', type: 'fixed', value: 20 }
  ]);

  const cases = [['NOEXISTE', 'COUPON_NOT_FOUND'], ['CADUCADO', 'COUPON_EXPIRED'], ['MINIMO', 'COUPON_MIN_AMOUNT'],
    ['FUTURO', 'COUPON_NOT_STARTED'], ['TODO', 'AMOUNT_TOO_LOW']];

  await fillCart(tokenAna, 2);
  for (const [code, error] of cases) {
    const { body } = await request('POST', '/api/checkout', tokenAna, { couponCode: code });
    assert.equal(body.error.code, error, code);
  }

  assert.equal(await Order.countDocuments({}), 0);
  assert.equal(await CartItem.countDocuments({}), 1);
});

test('dos compras simultáneas no superan los usos máximos del cupón', async () => {
  await Coupon.create({ code: 'UNICO', type: 'fixed', value: 5, maxUses: 1 });
  await Promise.all([fillCart(tokenAna, 2), fillCart(tokenLuis, 2)]);

  const results = await Promise.all([
    request('POST', '/api/checkout', tokenAna, { couponCode: 'UNICO' }),
    request('POST', '/api/checkout', tokenLuis, { couponCode: 'UNICO' })
  ]);

  const statuses = results.map((result) => result.status).sort();
  assert.deepEqual(statuses, [201, 422]);
  assert.equal(results.find((result) => result.status === 422).body.error.code, 'COUPON_EXHAUSTED');
  assert.equal((await Coupon.findOne({ code: 'UNICO' })).usesCount, 1);
  assert.equal(await Order.countDocuments({ couponCode: 'UNICO' }), 1);
});

test('cancelar el pedido libera el uso y el cliente puede volver a usar el cupón', async () => {
  await Coupon.create({ code: 'UNAVEZ', type: 'fixed', value: 5, maxUsesPerUser: 1 });

  const first = await checkout(tokenAna, { couponCode: 'UNAVEZ' });
  assert.equal(first.status, 201);

  const cancelled = await request('POST', `/api/checkout/orders/${first.body.data.order.id}/cancel`, tokenAna);
  assert.equal(cancelled.status, 200);
  assert.equal((await Coupon.findOne({ code: 'UNAVEZ' })).usesCount, 0);

  const second = await checkout(tokenAna, { couponCode: 'UNAVEZ' });
  assert.equal(second.status, 201);
  await pay(second.body.data.order.id);

  const third = await checkout(tokenAna, { couponCode: 'UNAVEZ' });
  assert.equal(third.status, 422);
  assert.equal(third.body.error.code, 'COUPON_USER_LIMIT');
});

// --- Facturas ---

test('al pagar se emite la factura con número correlativo del año, sin duplicados en pagos simultáneos', async () => {
  const a = await checkout(tokenAna);
  const b = await checkout(tokenLuis);

  await Promise.all([pay(a.body.data.order.id), pay(a.body.data.order.id), pay(b.body.data.order.id)]);

  const tickets = await Ticket.find({ status: 'issued' }).sort({ number: 1 }).lean();
  const year = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Madrid', year: 'numeric' }).format(new Date());
  assert.deepEqual(tickets.map((ticket) => ticket.number), [`F${year}-000001`, `F${year}-000002`]);
  assert.ok(tickets.every((ticket) => ticket.issuedAt));

  const order = await Order.findById(a.body.data.order.id).lean();
  assert.deepEqual(order.statusHistory.map((entry) => entry.status), ['pending', 'paid']);
});

test('el PDF de la factura solo existe tras el pago y solo para su dueño o un admin', async () => {
  const { body } = await checkout(tokenAna);
  const orderId = body.data.order.id;

  const early = await request('GET', `/api/checkout/orders/${orderId}/invoice.pdf`, tokenAna);
  assert.equal(early.status, 409);
  assert.equal(early.body.error.code, 'INVOICE_NOT_ISSUED');

  await pay(orderId);

  const own = await request('GET', `/api/checkout/orders/${orderId}/invoice.pdf`, tokenAna);
  assert.equal(own.status, 200);
  assert.equal(own.headers.get('content-type'), 'application/pdf');
  assert.match(own.headers.get('content-disposition'), /factura-F\d{4}-000001\.pdf/);
  assert.equal(own.body.subarray(0, 5).toString(), '%PDF-');

  const admin = await request('GET', `/api/orders/${orderId}/invoice.pdf`, tokenAdmin);
  assert.equal(admin.status, 200);

  const other = await request('GET', `/api/checkout/orders/${orderId}/invoice.pdf`, tokenLuis);
  assert.equal(other.status, 404);
});

// --- Gestión de pedidos ---

test('el listado global filtra por estado y busca por email del cliente', async () => {
  const a = await checkout(tokenAna);
  await checkout(tokenLuis);
  await pay(a.body.data.order.id);

  const paid = await request('GET', '/api/orders?status=paid', tokenAdmin);
  assert.equal(paid.body.data.total, 1);
  assert.equal(paid.body.data.orders[0].user.email, 'ana@test.com');

  const byEmail = await request('GET', '/api/orders?search=luis@', tokenAdmin);
  assert.equal(byEmail.body.data.total, 1);
  assert.equal(byEmail.body.data.orders[0].user.username, 'luis');

  const pendingToPrint = await request('GET', '/api/orders?status=paid&fulfillmentStatus=unfulfilled', tokenAdmin);
  assert.equal(pendingToPrint.body.data.total, 1);
});

test('el envío avanza paso a paso solo en pedidos pagados y queda en el historial', async () => {
  const { body } = await checkout(tokenAna);
  const orderId = body.data.order.id;

  const unpaid = await request('PATCH', `/api/orders/${orderId}/fulfillment`, tokenAdmin, { status: 'printing' });
  assert.equal(unpaid.status, 409);
  assert.equal(unpaid.body.error.code, 'ORDER_NOT_PAID');

  await pay(orderId);

  const skip = await request('PATCH', `/api/orders/${orderId}/fulfillment`, tokenAdmin, { status: 'shipped' });
  assert.equal(skip.status, 409);
  assert.equal(skip.body.error.code, 'INVALID_FULFILLMENT_TRANSITION');

  const printing = await request('PATCH', `/api/orders/${orderId}/fulfillment`, tokenAdmin, { status: 'printing' });
  assert.equal(printing.status, 200);
  assert.equal(printing.body.data.nextFulfillmentStatus, 'shipped');

  const shipped = await request('PATCH', `/api/orders/${orderId}/fulfillment`, tokenAdmin, {
    status: 'shipped', trackingNumber: 'ES123', carrier: 'Correos', note: 'Caja pequeña'
  });
  assert.equal(shipped.status, 200);
  assert.equal(shipped.body.data.order.trackingNumber, 'ES123');
  assert.deepEqual(
    shipped.body.data.order.statusHistory.map((entry) => entry.status),
    ['pending', 'paid', 'printing', 'shipped']
  );

  // El cliente ve el seguimiento en su pedido.
  const own = await request('GET', `/api/checkout/orders/${orderId}`, tokenAna);
  assert.equal(own.body.data.order.fulfillmentStatus, 'shipped');
  assert.equal(own.body.data.order.carrier, 'Correos');
  assert.equal(own.body.data.order.adminNotes, undefined);

  assert.equal(await AuditLog.countDocuments({ entity: 'Order', action: 'order_fulfillment' }), 2);
});

test('el admin cancela pedidos pendientes pero no pagados, y guarda notas internas', async () => {
  await Coupon.create({ code: 'ADMIN5', type: 'fixed', value: 5 });
  const pending = await checkout(tokenAna, { couponCode: 'ADMIN5' });
  const paid = await checkout(tokenLuis);
  await pay(paid.body.data.order.id);

  const cancel = await request('PATCH', `/api/orders/${pending.body.data.order.id}/cancel`, tokenAdmin, { note: 'Duplicado' });
  assert.equal(cancel.status, 200);
  assert.equal(cancel.body.data.order.status, 'cancelled');
  assert.equal((await Coupon.findOne({ code: 'ADMIN5' })).usesCount, 0);
  assert.equal((await Ticket.findOne({ orderId: pending.body.data.order.id })).status, 'cancelled');

  const cannot = await request('PATCH', `/api/orders/${paid.body.data.order.id}/cancel`, tokenAdmin, {});
  assert.equal(cannot.status, 409);
  assert.equal(cannot.body.error.code, 'ORDER_ALREADY_PAID');

  const notes = await request('PATCH', `/api/orders/${paid.body.data.order.id}/notes`, tokenAdmin, { adminNotes: 'Cliente VIP' });
  assert.equal(notes.status, 200);
  assert.equal(notes.body.data.order.adminNotes, 'Cliente VIP');
});
