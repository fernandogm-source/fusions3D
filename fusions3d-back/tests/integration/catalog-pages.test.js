const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

process.env.JWT_SECRET ??= 'test-access-secret-with-at-least-32-bytes!!';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-with-at-least-32-bytes!';

const app = require('../../src/app');
const { signAccessToken } = require('../../src/utils/jwt.util');
const Category = require('../../src/models/category.model');
const Material = require('../../src/models/material.model');
const Print = require('../../src/models/print.model');
const PrintVariant = require('../../src/models/printVariant.model');
const Role = require('../../src/models/role.model');
const User = require('../../src/models/user.model');

let mongod;
let server;
let baseUrl;
let tokenAdmin;
let tokenCustomer;

async function request(path, accessToken) {
  const headers = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const response = await fetch(`${baseUrl}${path}`, { headers });
  return { status: response.status, body: await response.json() };
}

before(async () => {
  mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongod.getUri('fusions3d-catalog-pages-test'));
  await Promise.all([User.createIndexes(), Print.createIndexes(), PrintVariant.createIndexes()]);

  const category = await Category.create({ name: 'Hogar', slug: 'hogar', status: 'published', isActive: true });
  const material = await Material.create({ name: 'PLA', slug: 'pla', isActive: true });

  const [soporteMesa, soportePared, dragon, maceta] = await Print.create([
    { name: 'Soporte mesa', slug: 'soporte-mesa', description: 'Soporte', categoryId: category._id, status: 'published', isActive: true },
    { name: 'Soporte pared', slug: 'soporte-pared', description: 'Soporte', categoryId: category._id, status: 'published', isActive: true },
    { name: 'Figura dragón', slug: 'figura-dragon', description: 'Figura', categoryId: category._id, status: 'published', isActive: true },
    { name: 'Maceta vieja', slug: 'maceta-vieja', description: 'Maceta', categoryId: category._id, status: 'published', isActive: false, deletedAt: new Date() }
  ]);

  await PrintVariant.create([
    { printId: soporteMesa._id, materialId: material._id, sku: 'SM-A', slug: 'soporte-mesa-pla-negro', color: 'Negro', colorSlug: 'negro', salePrice: 10, costPrice: 4, printTime: 60 },
    { printId: soporteMesa._id, materialId: material._id, sku: 'SM-B', slug: 'soporte-mesa-pla-azul', color: 'Azul', colorSlug: 'azul', salePrice: 10, costPrice: 4, printTime: 60 },
    { printId: soportePared._id, materialId: material._id, sku: 'SP-A', slug: 'soporte-pared-pla-negro', color: 'Negro', colorSlug: 'negro', salePrice: 12, costPrice: 4, printTime: 60 },
    { printId: dragon._id, materialId: material._id, sku: 'FD-A', slug: 'figura-dragon-pla-verde', color: 'Verde', colorSlug: 'verde', salePrice: 15, costPrice: 5, printTime: 90 },
    { printId: maceta._id, materialId: material._id, sku: 'MV-A', slug: 'maceta-vieja-pla-gris', color: 'Gris', colorSlug: 'gris', salePrice: 8, costPrice: 3, printTime: 30, deletedAt: new Date() }
  ]);

  const adminRole = await Role.create({ name: 'ADMIN' });
  const customerRole = await Role.create({ name: 'USER' });
  const admin = await User.create({ email: 'admin@test.com', username: 'admin', passwordHash: 'hash', role: adminRole._id });
  const customer = await User.create({ email: 'ana@test.com', username: 'ana', passwordHash: 'hash', role: customerRole._id });

  tokenAdmin = signAccessToken(admin._id, adminRole._id).token;
  tokenCustomer = signAccessToken(customer._id, customerRole._id).token;

  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

test('la paginación de impresiones exige rol ADMIN', async () => {
  const { status } = await request('/api/prints/page', tokenCustomer);

  assert.equal(status, 403);
});

test('impresiones pagina el catálogo y devuelve el total', async () => {
  const { status, body } = await request('/api/prints/page?limit=2&page=1', tokenAdmin);

  assert.equal(status, 200);
  assert.equal(body.data.total, 3);
  assert.equal(body.data.items.length, 2);
  assert.equal(body.data.page, 1);
  assert.equal(body.data.limit, 2);
  assert.deepEqual(body.data.items.map((print) => print.name), ['Figura dragón', 'Soporte mesa']);

  const second = await request('/api/prints/page?limit=2&page=2', tokenAdmin);
  assert.deepEqual(second.body.data.items.map((print) => print.name), ['Soporte pared']);
});

test('impresiones busca por nombre sin distinguir mayúsculas y el total respeta el filtro', async () => {
  const { body } = await request('/api/prints/page?search=SOPORTE&limit=1', tokenAdmin);

  assert.equal(body.data.total, 2);
  assert.equal(body.data.items.length, 1);
  assert.equal(body.data.items[0].name, 'Soporte mesa');
});

test('impresiones escapa el texto de búsqueda como literal', async () => {
  const { body } = await request('/api/prints/page?search=.*', tokenAdmin);

  assert.equal(body.data.total, 0);
});

test('la papelera de impresiones muestra solo las eliminadas', async () => {
  const { body } = await request('/api/prints/page?view=trash', tokenAdmin);

  assert.equal(body.data.total, 1);
  assert.equal(body.data.items[0].name, 'Maceta vieja');
});

test('una vista desconocida devuelve 400', async () => {
  const { status, body } = await request('/api/prints/page?view=todo', tokenAdmin);

  assert.equal(status, 400);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
});

test('variantes pagina y busca por nombre de la impresión', async () => {
  const all = await request('/api/print-variants/page?limit=10', tokenAdmin);
  assert.equal(all.body.data.total, 4);

  const soporte = await request('/api/print-variants/page?search=soporte&limit=2&page=2', tokenAdmin);
  assert.equal(soporte.body.data.total, 3);
  assert.equal(soporte.body.data.items.length, 1);
  assert.equal(soporte.body.data.items[0].printId.name, 'Soporte pared');
});

test('variantes filtra por el nombre de su impresión y no por su SKU', async () => {
  const byPrint = await request('/api/print-variants/page?search=dragón', tokenAdmin);
  assert.deepEqual(byPrint.body.data.items.map((variant) => variant.sku), ['FD-A']);

  const bySku = await request('/api/print-variants/page?search=SM-A', tokenAdmin);
  assert.equal(bySku.body.data.total, 0);
});

test('la papelera de variantes muestra solo las eliminadas', async () => {
  const { body } = await request('/api/print-variants/page?view=trash', tokenAdmin);

  assert.equal(body.data.total, 1);
  assert.equal(body.data.items[0].sku, 'MV-A');
});
