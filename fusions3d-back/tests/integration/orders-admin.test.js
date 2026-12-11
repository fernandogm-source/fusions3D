const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

process.env.JWT_SECRET ??= 'test-access-secret-with-at-least-32-bytes!!';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-with-at-least-32-bytes!';

const app = require('../../src/app');
const { signAccessToken } = require('../../src/utils/jwt.util');
const Profile = require('../../src/models/profile.model');
const Role = require('../../src/models/role.model');
const User = require('../../src/models/user.model');
const Order = require('../../src/models/order.model');

let mongod;
let server;
let baseUrl;
let tokenAdmin;
let tokenCustomer;
let anaId;
let luisId;
let ordersAna;

async function request(method, path, accessToken) {
  const headers = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const response = await fetch(`${baseUrl}${path}`, { method, headers });
  return { status: response.status, body: await response.json() };
}

async function createOrder(userId, createdAt, code) {
  const order = await Order.create({ userId, amount: 10, status: 'paid', code });
  await Order.collection.updateOne({ _id: order._id }, { $set: { createdAt } });
  return order;
}

before(async () => {
  mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongod.getUri('fusions3d-orders-test'));
  await Promise.all([User.createIndexes(), Order.createIndexes()]);

  const adminRole = await Role.create({ name: 'ADMIN' });
  const customerRole = await Role.create({ name: 'USER' });
  const admin = await User.create({ email: 'admin@test.com', username: 'admin', passwordHash: 'hash', role: adminRole._id });
  const ana = await User.create({ email: 'ana@test.com', username: 'ana', passwordHash: 'hash', role: customerRole._id });
  const luis = await User.create({ email: 'luis@test.com', username: 'luis', passwordHash: 'hash', role: customerRole._id });
  await Profile.create({ userId: luis._id, name: 'Marta Ruiz' });

  anaId = ana._id;
  luisId = luis._id;
  tokenAdmin = signAccessToken(admin._id, adminRole._id).token;
  tokenCustomer = signAccessToken(ana._id, customerRole._id).token;

  ordersAna = [
    await createOrder(ana._id, new Date('2026-01-10T12:00:00Z'), 'F3D-AAAA1111'),
    await createOrder(ana._id, new Date('2026-03-05T12:00:00Z'), 'F3D-BBBB2222'),
    await createOrder(luis._id, new Date('2026-03-05T12:00:00Z'), 'F3D-CCCC3333')
  ];

  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

test('los pedidos de admin exigen rol ADMIN', async () => {
  const { status, body } = await request('GET', `/api/orders?userId=${anaId}`, tokenCustomer);

  assert.equal(status, 403);
  assert.ok(body.error);
});

test('admin lista solo los pedidos del usuario indicado, más recientes primero', async () => {
  const { status, body } = await request('GET', `/api/orders?userId=${anaId}`, tokenAdmin);

  assert.equal(status, 200);
  assert.equal(body.data.total, 2);
  assert.deepEqual(body.data.orders.map((order) => order.code), ['F3D-BBBB2222', 'F3D-AAAA1111']);
});

test('el filtro por código busca sin distinguir mayúsculas', async () => {
  const { body } = await request('GET', `/api/orders?userId=${anaId}&code=aaaa`, tokenAdmin);

  assert.equal(body.data.total, 1);
  assert.equal(body.data.orders[0].code, 'F3D-AAAA1111');
});

test('el filtro por rango de fechas incluye from y excluye to', async () => {
  const from = encodeURIComponent('2026-03-05T00:00:00.000Z');
  const to = encodeURIComponent('2026-03-06T00:00:00.000Z');
  const { body } = await request('GET', `/api/orders?userId=${anaId}&from=${from}&to=${to}`, tokenAdmin);

  assert.equal(body.data.total, 1);
  assert.equal(body.data.orders[0].code, 'F3D-BBBB2222');
});

test('un rango con from posterior a to devuelve 400', async () => {
  const from = encodeURIComponent('2026-03-06T00:00:00.000Z');
  const to = encodeURIComponent('2026-03-05T00:00:00.000Z');
  const { status, body } = await request('GET', `/api/orders?userId=${anaId}&from=${from}&to=${to}`, tokenAdmin);

  assert.equal(status, 400);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
});

test('sin userId lista los pedidos de todos los usuarios con su email', async () => {
  const { status, body } = await request('GET', '/api/orders', tokenAdmin);

  assert.equal(status, 200);
  assert.equal(body.data.total, 3);
  assert.ok(body.data.orders.every((order) => order.user?.email));
});

test('admin puede ver el detalle de un pedido de cualquier usuario', async () => {
  const { status, body } = await request('GET', `/api/orders/${ordersAna[0]._id}`, tokenAdmin);

  assert.equal(status, 200);
  assert.equal(body.data.order.code, 'F3D-AAAA1111');
});

test('un detalle inexistente devuelve 404', async () => {
  const { status, body } = await request('GET', '/api/orders/64b000000000000000000000', tokenAdmin);

  assert.equal(status, 404);
  assert.equal(body.error.code, 'ORDER_NOT_FOUND');
});

test('buscar usuarios por email, usuario o nombre de perfil', async () => {
  const byEmail = await request('GET', '/api/users?search=ana@', tokenAdmin);
  assert.deepEqual(byEmail.body.data.map((user) => user.username), ['ana']);

  const byName = await request('GET', '/api/users?search=marta', tokenAdmin);
  assert.deepEqual(byName.body.data.map((user) => user.username), ['luis']);

  const all = await request('GET', '/api/users', tokenAdmin);
  assert.equal(all.body.data.length, 3);
});
