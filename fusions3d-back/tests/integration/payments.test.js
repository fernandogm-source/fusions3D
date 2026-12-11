const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const Stripe = require('stripe');

process.env.JWT_SECRET ??= 'test-access-secret-with-at-least-32-bytes!!';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-with-at-least-32-bytes!';
process.env.STRIPE_SECRET_KEY ??= 'sk_test_only_for_webhook_signature_tests';
process.env.STRIPE_WEBHOOK_SECRET ??= 'whsec_only_for_webhook_signature_tests';

const stripeSigner = new Stripe(process.env.STRIPE_SECRET_KEY);

const app = require('../../src/app');
const stripeClient = require('../../src/clients/stripe.client');
const { signAccessToken } = require('../../src/utils/jwt.util');
const Category = require('../../src/models/category.model');
const Image = require('../../src/models/image.model');
const Material = require('../../src/models/material.model');
const Print = require('../../src/models/print.model');
const PrintVariant = require('../../src/models/printVariant.model');
const Role = require('../../src/models/role.model');
const User = require('../../src/models/user.model');
const Profile = require('../../src/models/profile.model');
const Cart = require('../../src/models/cart.model');
const CartItem = require('../../src/models/cart-item.model');
const Order = require('../../src/models/order.model');
const OrderItem = require('../../src/models/order-item.model');
const Payment = require('../../src/models/payment.model');
const Ticket = require('../../src/models/ticket.model');
const IdempotencyKey = require('../../src/models/idempotency-key.model');

let mongod;
let server;
let baseUrl;
let tokenAna;
let tokenLuis;
let variantA;
let stripeIntents;
let stripeCreateCalls;
let originalCreate;
let originalRetrieve;
let originalCancel;

function installStripeFake() {
  stripeIntents = new Map();
  stripeCreateCalls = 0;
  const byKey = new Map();

  stripeClient.createPaymentIntent = async (params, idempotencyKey) => {
    stripeCreateCalls++;
    if (byKey.has(idempotencyKey)) return byKey.get(idempotencyKey);

    const id = `pi_${randomUUID().replace(/-/g, '')}`;
    const intent = {
      id,
      status: 'requires_payment_method',
      client_secret: `${id}_secret`,
      amount: params.amount,
      currency: params.currency,
      metadata: params.metadata
    };
    stripeIntents.set(id, intent);
    byKey.set(idempotencyKey, intent);
    return intent;
  };

  stripeClient.retrievePaymentIntent = async (id) => {
    const intent = stripeIntents.get(id);
    if (!intent) throw new Error(`No such payment_intent: ${id}`);
    return intent;
  };

  stripeClient.cancelPaymentIntent = async (id) => {
    const intent = stripeIntents.get(id);
    if (!intent) throw new Error(`No such payment_intent: ${id}`);
    intent.status = 'canceled';
    return intent;
  };
}

/** Silencia console.error/warn durante `fn` (los casos que alertan a propósito). */
async function quietly(fn) {
  const { error, warn } = console;
  console.error = () => {};
  console.warn = () => {};
  try {
    return await fn();
  } finally {
    console.error = error;
    console.warn = warn;
  }
}

async function seed() {
  const categoria = await Category.create({ name: 'Hogar', slug: 'hogar', status: 'published', isActive: true });
  const material = await Material.create({ name: 'PLA', slug: 'pla', isActive: true });

  const soporte = await Print.create({
    name: 'Soporte', slug: 'soporte', description: 'Soporte', categoryId: categoria._id,
    status: 'published', isActive: true
  });

  [variantA] = await PrintVariant.create([
    { printId: soporte._id, materialId: material._id, sku: 'SOP-A', slug: 'soporte-pla-negro', color: 'Negro', colorSlug: 'negro', salePrice: 10, costPrice: 4, printTime: 60 }
  ]);

  await Image.create([
    { entityType: 'Print', entityId: soporte._id, imageUrl: 'https://img.test/portada.jpg', altText: 'Portada', position: 0, isCover: true, status: 'published', isActive: true }
  ]);

  const userRole = await Role.create({ name: 'USER' });
  const ana = await User.create({ email: 'ana@test.com', username: 'ana', passwordHash: 'hash', role: userRole._id });
  const luis = await User.create({ email: 'luis@test.com', username: 'luis', passwordHash: 'hash', role: userRole._id });

  // El checkout exige una dirección de envío en el perfil.
  await Profile.create([
    { userId: ana._id, name: 'Ana', addresses: [{ street: 'Calle Mayor 1', city: 'Valencia', postalCode: '46001', country: 'España', isDefault: true }] },
    { userId: luis._id, name: 'Luis', addresses: [{ street: 'Calle Mayor 1', city: 'Valencia', postalCode: '46001', country: 'España', isDefault: true }] }
  ]);

  tokenAna = signAccessToken(ana._id, userRole._id).token;
  tokenLuis = signAccessToken(luis._id, userRole._id).token;
}

async function request(method, path, accessToken, body, extraHeaders = {}) {
  const headers = { ...extraHeaders };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (body) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && !headers['Idempotency-Key']) headers['Idempotency-Key'] = randomUUID();

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: response.status, body: await response.json() };
}

async function resetData() {
  await Promise.all([
    CartItem.deleteMany({}),
    Cart.deleteMany({}),
    Order.deleteMany({}),
    OrderItem.deleteMany({}),
    Payment.deleteMany({}),
    Ticket.deleteMany({}),
    IdempotencyKey.deleteMany({})
  ]);
}

async function fillCart(accessToken, variantId, quantity = 1) {
  for (let i = 0; i < quantity; i++) {
    await request('POST', '/api/cart/items', accessToken, { variantId: String(variantId) });
  }
}

async function createPendingOrder(accessToken = tokenAna, quantity = 2) {
  await fillCart(accessToken, variantA._id, quantity);
  const { body } = await request('POST', '/api/checkout', accessToken);
  return body.data.order;
}

function markSucceeded(paymentIntentId) {
  stripeIntents.get(paymentIntentId).status = 'succeeded';
}

function webhookEvent(type, intent) {
  return {
    id: `evt_${randomUUID().replace(/-/g, '')}`,
    object: 'event',
    type,
    data: { object: intent }
  };
}

async function sendWebhook(event, { secret = process.env.STRIPE_WEBHOOK_SECRET, signature } = {}) {
  const payload = JSON.stringify(event);
  const headers = { 'Content-Type': 'application/json' };

  if (signature !== undefined) {
    headers['Stripe-Signature'] = signature;
  } else if (secret) {
    headers['Stripe-Signature'] = stripeSigner.webhooks.generateTestHeaderString({ payload, secret });
  }

  const response = await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers,
    body: payload
  });

  return { status: response.status, body: await response.json() };
}

before(async () => {
  mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongod.getUri('fusions3d-test-payments'));
  await Promise.all([
    Print.createIndexes(),
    PrintVariant.createIndexes(),
    CartItem.createIndexes(),
    Cart.createIndexes(),
    IdempotencyKey.createIndexes(),
    User.createIndexes(),
    Order.createIndexes(),
    OrderItem.createIndexes(),
    Payment.createIndexes(),
    Ticket.createIndexes()
  ]);
  await seed();

  originalCreate = stripeClient.createPaymentIntent;
  originalRetrieve = stripeClient.retrievePaymentIntent;
  originalCancel = stripeClient.cancelPaymentIntent;
  installStripeFake();

  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  stripeClient.createPaymentIntent = originalCreate;
  stripeClient.retrievePaymentIntent = originalRetrieve;
  stripeClient.cancelPaymentIntent = originalCancel;
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

test('crear intento sin sesión devuelve 401', async () => {
  const { status, body } = await request('POST', '/api/payments/64b000000000000000000000/intent', null);

  assert.equal(status, 401);
  assert.equal(body.error.code, 'AUTHENTICATION_REQUIRED');
});

test('un usuario sin rol USER no puede crear intentos de pago', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  const customerRole = await Role.create({ name: 'customer' });
  const other = await User.create({ email: 'other@test.com', username: 'other', passwordHash: 'hash', role: customerRole._id });
  const otherToken = signAccessToken(other._id, customerRole._id).token;

  const { status, body } = await request('POST', `/api/payments/${order.id}/intent`, otherToken);

  assert.equal(status, 403);
  assert.equal(body.error.code, 'FORBIDDEN');
});

test('crear el intento devuelve client_secret y guarda el PaymentIntent en el pago', async () => {
  await resetData();
  stripeCreateCalls = 0;
  const order = await createPendingOrder(tokenAna, 2);

  const { status, body } = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);

  assert.equal(status, 200);
  assert.ok(body.data.clientSecret);
  assert.equal(body.data.status, 'requires_payment_method');

  const payment = await Payment.findOne({ orderId: order.id }).lean();
  assert.equal(payment.stripePaymentIntentId, body.data.paymentIntentId);
  assert.ok(payment.idempotencyKey);
  assert.equal(stripeCreateCalls, 1);
});

test('repetir el intento reutiliza el mismo PaymentIntent', async () => {
  await resetData();
  stripeCreateCalls = 0;
  const order = await createPendingOrder(tokenAna, 1);

  const first = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  const second = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);

  assert.equal(first.body.data.paymentIntentId, second.body.data.paymentIntentId);
  assert.equal(second.body.data.clientSecret, first.body.data.clientSecret);
  assert.equal(stripeCreateCalls, 1);
});

test('10 intentos concurrentes del mismo pedido producen un solo PaymentIntent', async () => {
  await resetData();
  const intentsBefore = stripeIntents.size;
  const order = await createPendingOrder(tokenAna, 1);

  const responses = await Promise.all(
    Array.from({ length: 10 }, () => request('POST', `/api/payments/${order.id}/intent`, tokenAna))
  );

  assert.ok(responses.every((response) => response.status === 200));
  const ids = new Set(responses.map((response) => response.body.data.paymentIntentId));
  assert.equal(ids.size, 1);
  assert.equal(stripeIntents.size - intentsBefore, 1);
});

test('un intento cancelado en Stripe se reemplaza por uno nuevo', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  const first = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  stripeIntents.get(first.body.data.paymentIntentId).status = 'canceled';

  const retry = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);

  assert.equal(retry.status, 200);
  assert.notEqual(retry.body.data.paymentIntentId, first.body.data.paymentIntentId);
  const payment = await Payment.findOne({ orderId: order.id }).lean();
  assert.equal(payment.stripePaymentIntentId, retry.body.data.paymentIntentId);
  assert.equal(payment.intentAttempts, 1);
});

test('no se puede crear intento de un pedido de otro usuario', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);

  const { status, body } = await request('POST', `/api/payments/${order.id}/intent`, tokenLuis);

  assert.equal(status, 404);
  assert.equal(body.error.code, 'ORDER_NOT_FOUND');
});

test('no se puede crear intento de un pedido que ya está pagado', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  const intent = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  markSucceeded(intent.body.data.paymentIntentId);
  await request('POST', `/api/payments/${order.id}/confirm`, tokenAna);

  const { status, body } = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);

  assert.equal(status, 409);
  assert.equal(body.error.code, 'ORDER_NOT_PENDING');
});

test('confirmar sin PaymentIntent devuelve 409 y no cambia el pedido', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);

  const { status, body } = await request('POST', `/api/payments/${order.id}/confirm`, tokenAna);

  assert.equal(status, 409);
  assert.equal(body.error.code, 'PAYMENT_INTENT_MISSING');
  assert.equal((await Order.findById(order.id).lean()).status, 'pending');
});

test('si Stripe no ha completado el pago, confirmar devuelve 402 y el pedido sigue pendiente', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  await request('POST', `/api/payments/${order.id}/intent`, tokenAna);

  const { status, body } = await request('POST', `/api/payments/${order.id}/confirm`, tokenAna);

  assert.equal(status, 402);
  assert.equal(body.error.code, 'PAYMENT_NOT_COMPLETED');
  assert.equal((await Order.findById(order.id).lean()).status, 'pending');
  assert.equal((await Payment.findOne({ orderId: order.id }).lean()).status, 'pending');
  assert.equal((await Ticket.findOne({ orderId: order.id }).lean()).status, 'pending');
});

test('si el importe de Stripe no coincide con el pedido, confirmar devuelve 409', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  const intent = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  const stored = stripeIntents.get(intent.body.data.paymentIntentId);
  stored.status = 'succeeded';
  stored.amount = 1;

  const { status, body } = await request('POST', `/api/payments/${order.id}/confirm`, tokenAna);

  assert.equal(status, 409);
  assert.equal(body.error.code, 'PAYMENT_INTENT_MISMATCH');
  assert.equal((await Order.findById(order.id).lean()).status, 'pending');
});

test('confirmar con pago completado marca pedido, pago y ticket, y reutiliza el flujo existente', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 2);
  const intent = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  markSucceeded(intent.body.data.paymentIntentId);

  const { status, body } = await request('POST', `/api/payments/${order.id}/confirm`, tokenAna);

  assert.equal(status, 200);
  assert.equal(body.data.order.status, 'paid');
  assert.equal(body.data.payment.status, 'paid');
  assert.equal(body.data.ticket.status, 'issued');
  assert.equal((await Order.findById(order.id).lean()).status, 'paid');
  assert.equal((await Payment.findOne({ orderId: order.id }).lean()).status, 'paid');
  assert.equal((await Ticket.findOne({ orderId: order.id }).lean()).status, 'issued');
});

test('confirmar dos veces (doble click o reintento) no duplica nada', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  const intent = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  markSucceeded(intent.body.data.paymentIntentId);

  const first = await request('POST', `/api/payments/${order.id}/confirm`, tokenAna);
  const second = await request('POST', `/api/payments/${order.id}/confirm`, tokenAna);

  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.deepEqual(second.body, first.body);
  assert.equal(await Order.countDocuments({ _id: order.id, status: 'paid' }), 1);
  assert.equal(await Ticket.countDocuments({ orderId: order.id }), 1);
});

test('el carrito queda vacío tras crear el pedido y el pago no lo vuelve a tocar', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  assert.equal(await CartItem.countDocuments({}), 0);
  const intent = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  markSucceeded(intent.body.data.paymentIntentId);

  await request('POST', `/api/payments/${order.id}/confirm`, tokenAna);

  assert.equal(await CartItem.countDocuments({}), 0);
  const cart = await Cart.findOne({}).lean();
  assert.equal(cart.totalPrice, 0);
});

test('10 confirmaciones concurrentes dejan el pedido pagado una sola vez', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  const intent = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  markSucceeded(intent.body.data.paymentIntentId);

  const responses = await Promise.all(
    Array.from({ length: 10 }, () => request('POST', `/api/payments/${order.id}/confirm`, tokenAna))
  );

  assert.ok(responses.every((response) => response.status === 200));
  assert.equal(await Ticket.countDocuments({ orderId: order.id, status: 'issued' }), 1);
  assert.equal(await Payment.countDocuments({ orderId: order.id, status: 'paid' }), 1);
});

test('el webhook de pago completado marca pedido, pago y ticket sin llamar a confirm', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 2);
  const intent = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  const stored = stripeIntents.get(intent.body.data.paymentIntentId);
  markSucceeded(stored.id);

  const { status, body } = await sendWebhook(webhookEvent('payment_intent.succeeded', stored));

  assert.equal(status, 200);
  assert.equal(body.data.received, true);
  assert.equal(body.data.settled, true);
  assert.equal((await Order.findById(order.id).lean()).status, 'paid');
  assert.equal((await Payment.findOne({ orderId: order.id }).lean()).status, 'paid');
  assert.equal((await Ticket.findOne({ orderId: order.id }).lean()).status, 'issued');
});

test('una firma inválida devuelve 400 y no cambia el pedido', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  const intent = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  const stored = stripeIntents.get(intent.body.data.paymentIntentId);
  markSucceeded(stored.id);

  const { status, body } = await sendWebhook(webhookEvent('payment_intent.succeeded', stored), {
    signature: `t=1,v1=${'0'.repeat(64)}`
  });

  assert.equal(status, 400);
  assert.equal(body.error.code, 'WEBHOOK_INVALID_SIGNATURE');
  assert.equal((await Order.findById(order.id).lean()).status, 'pending');
  assert.equal((await Payment.findOne({ orderId: order.id }).lean()).status, 'pending');
});

test('entregar dos veces el webhook y confirmar después no duplica nada', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  const intent = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  const stored = stripeIntents.get(intent.body.data.paymentIntentId);
  markSucceeded(stored.id);
  const event = webhookEvent('payment_intent.succeeded', stored);

  const first = await sendWebhook(event);
  const second = await sendWebhook(event);
  const confirm = await request('POST', `/api/payments/${order.id}/confirm`, tokenAna);

  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(second.body.data.ignored, 'ALREADY_PAID');
  assert.equal(confirm.status, 200);
  assert.equal(confirm.body.data.order.status, 'paid');
  assert.equal(await Ticket.countDocuments({ orderId: order.id, status: 'issued' }), 1);
});

test('un PaymentIntent desconocido o un evento no manejado se ignoran sin tocar el pedido', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  const intent = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  const stored = stripeIntents.get(intent.body.data.paymentIntentId);
  markSucceeded(stored.id);

  const unknown = await sendWebhook(webhookEvent('payment_intent.succeeded', {
    id: 'pi_unknown',
    status: 'succeeded',
    amount: stored.amount,
    currency: stored.currency,
    metadata: stored.metadata
  }));
  const failed = await sendWebhook(webhookEvent('payment_intent.payment_failed', stored));

  assert.equal(unknown.status, 200);
  assert.equal(unknown.body.data.ignored, 'PAYMENT_INTENT_UNKNOWN');
  assert.equal(failed.status, 200);
  assert.equal(failed.body.data.ignored, 'EVENT_NOT_HANDLED');
  assert.equal((await Order.findById(order.id).lean()).status, 'pending');
});

test('un webhook con importe distinto se ignora y no marca el pedido como pagado', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  const intent = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  const stored = stripeIntents.get(intent.body.data.paymentIntentId);
  markSucceeded(stored.id);

  const { status, body } = await quietly(() => sendWebhook(webhookEvent('payment_intent.succeeded', {
    ...stored,
    amount: 1
  })));

  assert.equal(status, 200);
  assert.equal(body.data.ignored, 'PAYMENT_INTENT_MISMATCH');
  assert.equal((await Order.findById(order.id).lean()).status, 'pending');
  assert.equal((await Payment.findOne({ orderId: order.id }).lean()).status, 'pending');
});

test('un evento con livemode distinto al de la clave configurada se ignora', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  const intent = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  const stored = stripeIntents.get(intent.body.data.paymentIntentId);
  markSucceeded(stored.id);

  const event = { ...webhookEvent('payment_intent.succeeded', stored), livemode: true };
  const { status, body } = await quietly(() => sendWebhook(event));

  assert.equal(status, 200);
  assert.equal(body.data.ignored, 'LIVEMODE_MISMATCH');
  assert.equal((await Order.findById(order.id).lean()).status, 'pending');
});

test('si el PaymentIntent no llegó a guardarse, el webhook lo recupera por metadatos', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  const intent = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  const stored = stripeIntents.get(intent.body.data.paymentIntentId);
  markSucceeded(stored.id);
  await Payment.updateOne({ orderId: order.id }, { $unset: { stripePaymentIntentId: 1 } });

  const { status, body } = await sendWebhook(webhookEvent('payment_intent.succeeded', stored));

  assert.equal(status, 200);
  assert.equal(body.data.settled, true);
  assert.equal((await Order.findById(order.id).lean()).status, 'paid');
  assert.equal((await Payment.findOne({ orderId: order.id }).lean()).stripePaymentIntentId, stored.id);
});

test('los metadatos no reasignan un pago que ya tiene otro PaymentIntent', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  const intent = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  const stored = stripeIntents.get(intent.body.data.paymentIntentId);

  const { status, body } = await quietly(() => sendWebhook(webhookEvent('payment_intent.succeeded', {
    ...stored,
    id: 'pi_other',
    status: 'succeeded'
  })));

  assert.equal(status, 200);
  assert.equal(body.data.ignored, 'PAYMENT_INTENT_UNKNOWN');
  assert.equal((await Order.findById(order.id).lean()).status, 'pending');
});

test('una petición GET al webhook devuelve 405', async () => {
  const response = await fetch(`${baseUrl}/api/payments/webhook`);
  assert.equal(response.status, 405);
});

test('sin STRIPE_WEBHOOK_SECRET el webhook devuelve 503', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  const intent = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  const stored = stripeIntents.get(intent.body.data.paymentIntentId);
  markSucceeded(stored.id);
  const event = webhookEvent('payment_intent.succeeded', stored);
  const secret = process.env.STRIPE_WEBHOOK_SECRET;

  delete process.env.STRIPE_WEBHOOK_SECRET;
  try {
    const { status, body } = await sendWebhook(event, { secret: null });

    assert.equal(status, 503);
    assert.equal(body.error.code, 'WEBHOOK_NOT_CONFIGURED');
    assert.equal((await Order.findById(order.id).lean()).status, 'pending');
  } finally {
    process.env.STRIPE_WEBHOOK_SECRET = secret;
  }
});

test('cancelar un pedido pendiente sin intento lo marca cancelado junto a pago y ticket', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);

  const { status, body } = await request('POST', `/api/checkout/orders/${order.id}/cancel`, tokenAna);

  assert.equal(status, 200);
  assert.equal(body.data.order.status, 'cancelled');
  assert.equal((await Order.findById(order.id).lean()).status, 'cancelled');
  assert.equal((await Payment.findOne({ orderId: order.id }).lean()).status, 'cancelled');
  assert.equal((await Ticket.findOne({ orderId: order.id }).lean()).status, 'cancelled');
});

test('cancelar un pedido con intento cancela también el PaymentIntent en Stripe', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  const intent = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);

  const { status } = await request('POST', `/api/checkout/orders/${order.id}/cancel`, tokenAna);

  assert.equal(status, 200);
  assert.equal(stripeIntents.get(intent.body.data.paymentIntentId).status, 'canceled');
});

test('tras cancelar el pedido pendiente se puede volver a hacer checkout', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  await request('POST', `/api/checkout/orders/${order.id}/cancel`, tokenAna);

  await fillCart(tokenAna, variantA._id, 1);
  const { status } = await request('POST', '/api/checkout', tokenAna);

  assert.equal(status, 201);
  assert.equal(await Order.countDocuments({ status: 'pending' }), 1);
});

test('si Stripe ya cobró el pedido, cancelar lo marca pagado y devuelve 409', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  const intent = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  markSucceeded(intent.body.data.paymentIntentId);

  const { status, body } = await request('POST', `/api/checkout/orders/${order.id}/cancel`, tokenAna);

  assert.equal(status, 409);
  assert.equal(body.error.code, 'ORDER_ALREADY_PAID');
  assert.equal((await Order.findById(order.id).lean()).status, 'paid');
});

test('no se puede cancelar un pedido pagado, ya cancelado o de otro usuario', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);

  const other = await request('POST', `/api/checkout/orders/${order.id}/cancel`, tokenLuis);
  assert.equal(other.status, 404);

  await request('POST', `/api/checkout/orders/${order.id}/cancel`, tokenAna);
  const again = await request('POST', `/api/checkout/orders/${order.id}/cancel`, tokenAna);
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, 'ORDER_NOT_PENDING');
});

test('el webhook de un pedido cancelado se ignora y no lo marca como pagado', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  const intent = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  const stored = stripeIntents.get(intent.body.data.paymentIntentId);
  await request('POST', `/api/checkout/orders/${order.id}/cancel`, tokenAna);
  stored.status = 'succeeded';

  const { status, body } = await quietly(() => sendWebhook(webhookEvent('payment_intent.succeeded', stored)));

  assert.equal(status, 200);
  assert.equal(body.data.ignored, 'ORDER_CANCELLED');
  assert.equal((await Order.findById(order.id).lean()).status, 'cancelled');
  assert.equal((await Payment.findOne({ orderId: order.id }).lean()).status, 'cancelled');
});

test('confirmar un pedido cancelado devuelve 409', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
  await request('POST', `/api/checkout/orders/${order.id}/cancel`, tokenAna);

  const { status, body } = await request('POST', `/api/payments/${order.id}/confirm`, tokenAna);

  assert.equal(status, 409);
  assert.equal(body.error.code, 'ORDER_CANCELLED');
});

test('un error de Stripe al crear el intento se devuelve como 502, no con el estado de Stripe', async () => {
  await resetData();
  const order = await createPendingOrder(tokenAna, 1);
  const fakeCreate = stripeClient.createPaymentIntent;
  stripeClient.createPaymentIntent = async () => {
    throw new Stripe.errors.StripeAuthenticationError({ message: 'Invalid API Key provided', statusCode: 401 });
  };

  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, body } = await request('POST', `/api/payments/${order.id}/intent`, tokenAna);
    assert.equal(status, 502);
    assert.equal(body.error.code, 'PAYMENT_PROVIDER_ERROR');
  } finally {
    console.error = originalError;
    stripeClient.createPaymentIntent = fakeCreate;
  }
});
