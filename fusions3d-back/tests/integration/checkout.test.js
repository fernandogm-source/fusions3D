const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

process.env.JWT_SECRET ??= 'test-access-secret-with-at-least-32-bytes!!';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-with-at-least-32-bytes!';

const app = require('../../src/app');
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
let anaId;
let variantA;
let variantB;

async function seed() {
  const categoria = await Category.create({ name: 'Hogar', slug: 'hogar', status: 'published', isActive: true });
  const material = await Material.create({ name: 'PLA', slug: 'pla', isActive: true });

  const soporte = await Print.create({
    name: 'Soporte', slug: 'soporte', description: 'Soporte', categoryId: categoria._id,
    status: 'published', isActive: true
  });

  [variantA, variantB] = await PrintVariant.create([
    { printId: soporte._id, materialId: material._id, sku: 'SOP-A', slug: 'soporte-pla-negro', color: 'Negro', colorSlug: 'negro', salePrice: 10, costPrice: 4, printTime: 60 },
    { printId: soporte._id, materialId: material._id, sku: 'SOP-B', slug: 'soporte-petg-azul', color: 'Azul', colorSlug: 'azul', salePrice: 12, costPrice: 4, printTime: 60 }
  ]);

  await Image.create([
    { entityType: 'Print', entityId: soporte._id, imageUrl: 'https://img.test/portada.jpg', altText: 'Portada', position: 0, isCover: true, status: 'published', isActive: true }
  ]);

  const role = await Role.create({ name: 'USER' });
  const ana = await User.create({ email: 'ana@test.com', username: 'ana', passwordHash: 'hash', role: role._id });
  const luis = await User.create({ email: 'luis@test.com', username: 'luis', passwordHash: 'hash', role: role._id });

  // El checkout exige una dirección de envío en el perfil.
  await Profile.create([
    { userId: ana._id, name: 'Ana', addresses: [{ street: 'Calle Mayor 1', city: 'Valencia', postalCode: '46001', country: 'España', isDefault: true }] },
    { userId: luis._id, name: 'Luis', addresses: [{ street: 'Calle Mayor 1', city: 'Valencia', postalCode: '46001', country: 'España', isDefault: true }] }
  ]);

  anaId = ana._id;
  tokenAna = signAccessToken(ana._id, role._id).token;
  tokenLuis = signAccessToken(luis._id, role._id).token;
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

before(async () => {
  mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongod.getUri('fusions3d-test'));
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

  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

async function settleOrder(orderId) {
  await Order.updateOne({ _id: orderId }, { status: 'paid' });
  await Payment.updateOne({ orderId }, { status: 'paid' });
  await Ticket.updateOne({ orderId }, { status: 'issued' });
  await CartItem.deleteMany({});
  await Cart.updateMany({}, { totalItems: 0, totalPrice: 0 });
}

test('con un pedido pendiente no se puede hacer otro checkout', async () => {
  await resetData();
  await fillCart(tokenAna, variantA._id, 1);
  await request('POST', '/api/checkout', tokenAna);
  await fillCart(tokenAna, variantB._id, 1);

  const { status, body } = await request('POST', '/api/checkout', tokenAna);

  assert.equal(status, 409);
  assert.equal(body.error.code, 'PENDING_ORDER_EXISTS');
  assert.equal(await Order.countDocuments({}), 1);
});

test('el checkout sin sesión devuelve 401', async () => {
  const { status, body } = await request('POST', '/api/checkout', null);

  assert.equal(status, 401);
  assert.equal(body.error.code, 'AUTHENTICATION_REQUIRED');
});

test('el checkout sin Idempotency-Key devuelve 400', async () => {
  const response = await fetch(`${baseUrl}/api/checkout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenAna}` }
  });
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.error.code, 'IDEMPOTENCY_KEY_REQUIRED');
});

test('hacer checkout con el carrito vacío devuelve 400 y no crea pedidos', async () => {
  await resetData();

  const { status, body } = await request('POST', '/api/checkout', tokenAna);

  assert.equal(status, 400);
  assert.equal(body.error.code, 'CART_EMPTY');
  assert.equal(await Order.countDocuments({}), 0);
});

test('el checkout crea el pedido pendiente con pago y ticket pendientes, y vacía el carrito', async () => {
  await resetData();
  await fillCart(tokenAna, variantA._id, 2);
  await fillCart(tokenAna, variantB._id, 1);

  const { status, body } = await request('POST', '/api/checkout', tokenAna);

  assert.equal(status, 201);
  assert.match(body.data.order.code, /^F3D-[A-HJ-NP-Z2-9]{8}$/);
  assert.equal(body.data.order.amount, 32);
  assert.equal(body.data.order.status, 'pending');

  const order = await Order.findOne({}).lean();
  assert.equal(order.amount, 32);
  assert.equal(order.status, 'pending');

  const items = await OrderItem.find({ orderId: order._id }).lean();
  assert.equal(items.length, 2);
  const lineA = items.find((item) => String(item.variantId) === String(variantA._id));
  assert.equal(lineA.price, 10);
  assert.equal(lineA.quantity, 2);

  const payment = await Payment.findOne({ orderId: order._id }).lean();
  assert.equal(payment.amount, 32);
  assert.equal(payment.status, 'pending');

  const ticket = await Ticket.findOne({ orderId: order._id }).lean();
  assert.equal(ticket.amount, 32);
  assert.equal(ticket.status, 'pending');

  assert.equal(await CartItem.countDocuments({}), 0);
  const cart = await Cart.findOne({}).lean();
  assert.equal(cart.totalItems, 0);
  assert.equal(cart.totalPrice, 0);
});

test('el checkout usa el precio actual de la variante', async () => {
  await resetData();
  await fillCart(tokenAna, variantA._id, 1);
  await PrintVariant.updateOne({ _id: variantA._id }, { salePrice: 15 });

  try {
    const { status, body } = await request('POST', '/api/checkout', tokenAna);

    assert.equal(status, 201);
    assert.equal(body.data.order.amount, 15);
    const item = await OrderItem.findOne({}).lean();
    assert.equal(item.price, 15);
  } finally {
    await PrintVariant.updateOne({ _id: variantA._id }, { salePrice: 10 });
  }
});

test('cada pedido recibe un código único, aunque sea del mismo usuario o de otro', async () => {
  await resetData();

  await fillCart(tokenAna, variantA._id, 1);
  const first = await request('POST', '/api/checkout', tokenAna);
  await settleOrder(first.body.data.order.id);
  await fillCart(tokenAna, variantA._id, 1);
  const second = await request('POST', '/api/checkout', tokenAna);

  await fillCart(tokenLuis, variantB._id, 1);
  const luis = await request('POST', '/api/checkout', tokenLuis);

  const codes = [first, second, luis].map((response) => response.body.data.order.code);
  assert.equal(new Set(codes).size, 3);
  assert.equal(await Order.countDocuments({ code: { $in: codes } }), 3);
});

test('repetir la misma clave devuelve el mismo pedido sin crear otro', async () => {
  await resetData();
  await fillCart(tokenAna, variantA._id, 1);
  const key = randomUUID();

  const first = await request('POST', '/api/checkout', tokenAna, undefined, { 'Idempotency-Key': key });
  const replay = await request('POST', '/api/checkout', tokenAna, undefined, { 'Idempotency-Key': key });

  assert.equal(first.status, 201);
  assert.equal(replay.status, 201);
  assert.deepEqual(replay.body, first.body);
  assert.equal(await Order.countDocuments({}), 1);
});

test('reutilizar una clave con otro cuerpo devuelve 422', async () => {
  await resetData();
  await fillCart(tokenAna, variantA._id, 1);
  const key = randomUUID();
  await request('POST', '/api/checkout', tokenAna, undefined, { 'Idempotency-Key': key });

  const { status, body } = await request('POST', '/api/checkout', tokenAna, { couponCode: 'OTRO10' }, { 'Idempotency-Key': key });

  assert.equal(status, 422);
  assert.equal(body.error.code, 'IDEMPOTENCY_KEY_REUSED');
});

test('10 checkouts concurrentes con la misma clave crean un solo pedido', async () => {
  await resetData();
  await fillCart(tokenAna, variantA._id, 1);
  const key = randomUUID();

  const responses = await Promise.all(
    Array.from({ length: 10 }, () => request('POST', '/api/checkout', tokenAna, undefined, { 'Idempotency-Key': key }))
  );

  assert.ok(responses.every((response) => response.status === 201));
  assert.equal(await Order.countDocuments({}), 1);
});

test('un fallo a mitad del checkout no deja pedidos ni se consume el carrito', async () => {
  await resetData();
  await fillCart(tokenAna, variantA._id, 1);
  const key = randomUUID();
  const originalCreatePayment = require('../../src/repositories/checkout.repository').createPayment;
  const repository = require('../../src/repositories/checkout.repository');

  repository.createPayment = async () => {
    throw new Error('fallo forzado');
  };
  try {
    const { status } = await request('POST', '/api/checkout', tokenAna, undefined, { 'Idempotency-Key': key });
    assert.equal(status, 500);
  } finally {
    repository.createPayment = originalCreatePayment;
  }

  assert.equal(await Order.countDocuments({}), 0);
  assert.equal(await OrderItem.countDocuments({}), 0);
  assert.equal(await CartItem.countDocuments({}), 1);
});

test('listar pedidos devuelve solo los del usuario, más recientes primero', async () => {
  await resetData();
  await fillCart(tokenAna, variantA._id, 1);
  const first = await request('POST', '/api/checkout', tokenAna);
  await settleOrder(first.body.data.order.id);
  await fillCart(tokenAna, variantB._id, 1);
  const second = await request('POST', '/api/checkout', tokenAna);
  await fillCart(tokenLuis, variantA._id, 1);
  await request('POST', '/api/checkout', tokenLuis);

  const { status, body } = await request('GET', '/api/checkout/orders', tokenAna);

  assert.equal(status, 200);
  assert.equal(body.data.total, 2);
  assert.deepEqual(body.data.orders.map((order) => order.code), [second.body.data.order.code, first.body.data.order.code]);
  assert.equal(body.data.orders[0].amount, 12);
  assert.equal(body.data.orders[0].status, 'pending');
});

test('la lista pagina los pedidos', async () => {
  await resetData();
  for (let i = 0; i < 3; i++) {
    await fillCart(tokenAna, variantA._id, 1);
    const created = await request('POST', '/api/checkout', tokenAna);
    await settleOrder(created.body.data.order.id);
  }

  const { body } = await request('GET', '/api/checkout/orders?page=2&limit=2', tokenAna);

  assert.equal(body.data.total, 3);
  assert.equal(body.data.page, 2);
  assert.equal(body.data.limit, 2);
  assert.equal(body.data.orders.length, 1);
});

test('el detalle devuelve líneas con nombre, portada, pago y ticket', async () => {
  await resetData();
  await fillCart(tokenAna, variantA._id, 2);
  const created = await request('POST', '/api/checkout', tokenAna);

  const { status, body } = await request('GET', `/api/checkout/orders/${created.body.data.order.id}`, tokenAna);

  assert.equal(status, 200);
  assert.equal(body.data.order.code, created.body.data.order.code);
  assert.equal(body.data.items.length, 1);
  assert.equal(body.data.items[0].printName, 'Soporte');
  assert.equal(body.data.items[0].color, 'Negro');
  assert.equal(body.data.items[0].cover.imageUrl, 'https://img.test/portada.jpg');
  assert.equal(body.data.items[0].quantity, 2);
  assert.equal(body.data.items[0].totalPrice, 20);
  assert.equal(body.data.payment.status, 'pending');
  assert.equal(body.data.ticket.status, 'pending');
});

test('no se puede ver un pedido de otro usuario', async () => {
  await resetData();
  await fillCart(tokenAna, variantA._id, 1);
  const created = await request('POST', '/api/checkout', tokenAna);

  const { status, body } = await request('GET', `/api/checkout/orders/${created.body.data.order.id}`, tokenLuis);

  assert.equal(status, 404);
  assert.equal(body.error.code, 'ORDER_NOT_FOUND');
});

test('un id de pedido inválido devuelve 400', async () => {
  const { status, body } = await request('GET', '/api/checkout/orders/no-valido', tokenAna);

  assert.equal(status, 400);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
});
