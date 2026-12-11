const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

process.env.JWT_SECRET ??= 'test-access-secret-with-at-least-32-bytes!!';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-with-at-least-32-bytes!';

const app = require('../../src/app');
const { signAccessToken } = require('../../src/utils/jwt.util');
const AuditLog = require('../../src/models/audit-log.model');
const Category = require('../../src/models/category.model');
const Image = require('../../src/models/image.model');
const Material = require('../../src/models/material.model');
const Order = require('../../src/models/order.model');
const OrderItem = require('../../src/models/order-item.model');
const Print = require('../../src/models/print.model');
const PrintVariant = require('../../src/models/printVariant.model');
const Profile = require('../../src/models/profile.model');
const RefreshToken = require('../../src/models/refresh-token.model');
const Role = require('../../src/models/role.model');
const User = require('../../src/models/user.model');

let mongod;
let server;
let baseUrl;
let tokenAdmin;
let adminId;
let userRole;
let ana;
let categoryWithPrints;
let emptyCategories;
let material;

async function request(method, path, accessToken = tokenAdmin, body) {
  const headers = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (body) headers['Content-Type'] = 'application/json';

  const response = await fetch(`${baseUrl}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: await response.json() };
}

before(async () => {
  mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongod.getUri('fusions3d-admin-panel-test'));
  await Promise.all([User.createIndexes(), Category.createIndexes(), Print.createIndexes(), PrintVariant.createIndexes()]);

  const adminRole = await Role.create({ name: 'ADMIN' });
  userRole = await Role.create({ name: 'USER' });
  const admin = await User.create({ email: 'admin@test.com', username: 'admin', passwordHash: 'hash', role: adminRole._id });
  ana = await User.create({ email: 'ana@test.com', username: 'ana', passwordHash: 'hash', role: userRole._id });
  await User.create({ email: 'bea@test.com', username: 'bea', passwordHash: 'hash', role: userRole._id, isActive: false });
  await Profile.create({ userId: ana._id, name: 'Ana López', addresses: [{ street: 'Calle 1', city: 'Valencia', postalCode: '46001', country: 'España', isDefault: true }] });

  adminId = admin._id;
  tokenAdmin = signAccessToken(admin._id, adminRole._id).token;

  categoryWithPrints = await Category.create({ name: 'Hogar', slug: 'hogar', status: 'published' });
  emptyCategories = await Category.create([
    { name: 'Arte', slug: 'arte', status: 'draft' },
    { name: 'Cocina', slug: 'cocina', status: 'published' },
    { name: 'Deporte', slug: 'deporte', status: 'published' }
  ]);
  material = await Material.create({ name: 'PLA', slug: 'pla' });
  await Print.create({ name: 'Soporte', slug: 'soporte', description: 'Soporte', categoryId: categoryWithPrints._id, status: 'published' });

  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

test('las categorías se paginan, ordenan y filtran en el servidor', async () => {
  const desc = await request('GET', '/api/categories/page?limit=2&sort=name&dir=desc');
  assert.equal(desc.status, 200);
  assert.equal(desc.body.data.total, 4);
  assert.equal(desc.body.data.totalPages, 2);
  assert.deepEqual(desc.body.data.items.map((c) => c.name), ['Hogar', 'Deporte']);

  const drafts = await request('GET', '/api/categories/page?status=draft');
  assert.deepEqual(drafts.body.data.items.map((c) => c.name), ['Arte']);

  const search = await request('GET', '/api/categories/page?search=coc');
  assert.deepEqual(search.body.data.items.map((c) => c.name), ['Cocina']);
});

test('un campo de ordenación no permitido devuelve 400', async () => {
  const { status, body } = await request('GET', '/api/categories/page?sort=deletedAt');
  assert.equal(status, 400);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
});

test('los usuarios se buscan por nombre de perfil y se filtran por estado, con el nombre del rol', async () => {
  const byName = await request('GET', '/api/users/page?search=l%C3%B3pez');
  assert.deepEqual(byName.body.data.items.map((u) => u.username), ['ana']);
  assert.equal(byName.body.data.items[0].roleName, 'USER');

  const inactive = await request('GET', '/api/users/page?isActive=false');
  assert.deepEqual(inactive.body.data.items.map((u) => u.username), ['bea']);
});

test('la acción en bloque aplica las reglas de cada elemento y devuelve los fallos', async () => {
  const ids = [String(categoryWithPrints._id), String(emptyCategories[0]._id), String(emptyCategories[1]._id)];
  const { status, body } = await request('PATCH', '/api/categories/bulk', tokenAdmin, { ids, action: 'deactivate' });

  assert.equal(status, 200);
  assert.deepEqual(body.data.succeeded.sort(), ids.slice(1).sort());
  assert.equal(body.data.failed.length, 1);
  assert.equal(body.data.failed[0].id, ids[0]);
  assert.equal(body.data.failed[0].code, 'DEPENDENTS_EXIST');

  assert.equal((await Category.findById(categoryWithPrints._id)).isActive, true);
  assert.equal((await Category.findById(emptyCategories[0]._id)).isActive, false);

  // Repetir la desactivación no alterna el estado.
  await request('PATCH', '/api/categories/bulk', tokenAdmin, { ids: ids.slice(1), action: 'deactivate' });
  assert.equal((await Category.findById(emptyCategories[0]._id)).isActive, false);

  const logs = await AuditLog.find({ entity: 'Category', action: 'deactivate' }).lean();
  assert.equal(logs.length, 2);
  assert.ok(logs.every((log) => log.bulk && String(log.actorId) === String(adminId)));
});

test('la acción en bloque valida el cuerpo', async () => {
  const empty = await request('PATCH', '/api/categories/bulk', tokenAdmin, { ids: [], action: 'restore' });
  assert.equal(empty.status, 400);

  const unknown = await request('PATCH', '/api/categories/bulk', tokenAdmin, { ids: [String(material._id)], action: 'purge' });
  assert.equal(unknown.status, 400);
});

test('los cambios del panel quedan en la auditoría solo con los campos modificados y sin contraseñas', async () => {
  await request('PATCH', `/api/categories/${emptyCategories[2]._id}`, tokenAdmin, { name: 'Deportes' });
  await request('PATCH', `/api/users/${ana._id}`, tokenAdmin, { password: 'una-contraseña-nueva-segura' });

  const categoryLog = await AuditLog.findOne({ entity: 'Category', action: 'update' }).lean();
  assert.deepEqual(categoryLog.changes.before, { name: 'Deporte', slug: 'deporte' });
  assert.deepEqual(categoryLog.changes.after, { name: 'Deportes', slug: 'deportes' });
  assert.equal(categoryLog.actorEmail, 'admin@test.com');

  const userLog = await AuditLog.findOne({ entity: 'User', action: 'update' }).lean();
  assert.equal(JSON.stringify(userLog).includes('passwordHash'), false);
  assert.equal(userLog.changes.after.passwordUpdated, true);

  const { status, body } = await request('GET', `/api/audit-logs?entity=Category&action=update`);
  assert.equal(status, 200);
  assert.equal(body.data.total, 1);
  assert.equal(body.data.items[0].entityLabel, 'Deportes');
});

test('la auditoría es solo para administradores', async () => {
  const tokenAna = signAccessToken(ana._id, userRole._id).token;
  const { status } = await request('GET', '/api/audit-logs', tokenAna);
  assert.equal(status, 403);
});

test('cerrar sesiones revoca los refresh tokens e invalida los access tokens anteriores al momento', async () => {
  const oldToken = signAccessToken(ana._id, userRole._id).token;
  await RefreshToken.create({ tokenId: 'rt-1', userId: ana._id, expiresAt: new Date(Date.now() + 60_000) });
  await new Promise((resolve) => setTimeout(resolve, 1100));

  const { status, body } = await request('POST', `/api/users/${ana._id}/revoke-sessions`);
  assert.equal(status, 200);
  assert.ok(body.data.revokedAt);

  const me = await request('GET', '/api/cart', oldToken);
  assert.equal(me.status, 401);

  assert.equal(await RefreshToken.countDocuments({ userId: ana._id, revokedAt: null }), 0);

  await new Promise((resolve) => setTimeout(resolve, 1100));
  const freshToken = signAccessToken(ana._id, userRole._id).token;
  const after = await request('GET', '/api/cart', freshToken);
  assert.equal(after.status, 200);
});

test('la ficha de usuario reúne perfil, pedidos y sesiones', async () => {
  await Order.create([
    { userId: ana._id, amount: 30, subtotal: 30, status: 'paid' },
    { userId: ana._id, amount: 10, subtotal: 10, status: 'paid' },
    { userId: ana._id, amount: 5, subtotal: 5, status: 'cancelled' }
  ]);

  const { status, body } = await request('GET', `/api/users/${ana._id}/overview`);
  assert.equal(status, 200);
  assert.equal(body.data.user.roleName, 'USER');
  assert.equal(body.data.profile.name, 'Ana López');
  assert.equal(body.data.orders.total, 3);
  assert.equal(body.data.orders.totalSpent, 40);
  assert.equal(body.data.orders.averageOrder, 20);
  assert.equal(body.data.orders.recent.length, 3);
  assert.equal(body.data.sessions.active, 0);
  assert.equal(JSON.stringify(body.data).includes('passwordHash'), false);
});

test('las estadísticas del panel calculan ingresos, series sin huecos y totales del catálogo', async () => {
  const variant = await PrintVariant.create({
    printId: (await Print.findOne())._id, materialId: material._id, sku: 'SOP-1', slug: 'sop-1',
    color: 'Negro', salePrice: 10, costPrice: 4, printTime: 30
  });
  const order = await Order.findOne({ amount: 30 });
  await OrderItem.create({ orderId: order._id, variantId: variant._id, price: 10, costPrice: 4, quantity: 3 });

  const { status, body } = await request('GET', '/api/admin/stats?range=7d');
  assert.equal(status, 200);
  assert.equal(body.data.kpis.revenue.value, 40);
  assert.equal(body.data.kpis.paidOrders.value, 2);
  assert.equal(body.data.kpis.averageOrder.value, 20);
  assert.ok(body.data.sales.points.length >= 7);
  assert.equal(body.data.sales.points.reduce((sum, point) => sum + point.revenue, 0), 40);
  assert.equal(body.data.ordersByStatus.payment.cancelled, 1);
  assert.equal(body.data.fulfillment.count, 2);
  assert.equal(body.data.topVariants[0].sku, 'SOP-1');
  assert.equal(body.data.topVariants[0].units, 3);
  assert.equal(body.data.catalog.categories.total, 4);
  assert.equal(body.data.catalog.users.total, 3);

  const invalid = await request('GET', '/api/admin/stats?range=2y');
  assert.equal(invalid.status, 400);
});

test('las imágenes de una impresión guardan orden, portada y texto alternativo', async () => {
  const { status, body } = await request('POST', '/api/prints', tokenAdmin, {
    name: 'Jarrón',
    description: 'Jarrón decorativo',
    categoryId: String(categoryWithPrints._id),
    images: [
      { imageUrl: 'https://img.test/a.jpg', altText: 'Vista frontal' },
      { imageUrl: 'https://img.test/b.jpg', altText: 'Detalle', isCover: true },
      'https://img.test/c.jpg'
    ]
  });

  assert.equal(status, 201);
  const images = await Image.find({ entityId: body.data._id }).sort({ position: 1 }).lean();
  assert.deepEqual(images.map((image) => image.imageUrl), ['https://img.test/a.jpg', 'https://img.test/b.jpg', 'https://img.test/c.jpg']);
  assert.deepEqual(images.map((image) => image.isCover), [false, true, false]);
  assert.equal(images[0].altText, 'Vista frontal');
  assert.equal(images[2].altText, 'Jarrón');

  const twoCovers = await request('PATCH', `/api/prints/${body.data._id}`, tokenAdmin, {
    images: [{ imageUrl: 'https://img.test/a.jpg', isCover: true }, { imageUrl: 'https://img.test/b.jpg', isCover: true }]
  });
  assert.equal(twoCovers.status, 400);
});
