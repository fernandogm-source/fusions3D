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
const VariantReview = require('../../src/models/variant-review.model');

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
  await mongoose.connect(mongod.getUri('fusions3d-review-prints-test'));
  await Promise.all([User.createIndexes(), Print.createIndexes(), PrintVariant.createIndexes(), VariantReview.createIndexes()]);

  const category = await Category.create({ name: 'Hogar', slug: 'hogar', status: 'published', isActive: true });
  const material = await Material.create({ name: 'PLA', slug: 'pla', isActive: true });

  const [mesa, pared, dragon, sinComentarios] = await Print.create([
    { name: 'Soporte mesa', slug: 'soporte-mesa', description: 'Soporte', categoryId: category._id, status: 'published', isActive: true },
    { name: 'Soporte pared', slug: 'soporte-pared', description: 'Soporte', categoryId: category._id, status: 'published', isActive: true },
    { name: 'Figura dragón', slug: 'figura-dragon', description: 'Figura', categoryId: category._id, status: 'published', isActive: true },
    { name: 'Maceta', slug: 'maceta', description: 'Maceta', categoryId: category._id, status: 'published', isActive: true }
  ]);

  const [variantMesa, variantPared, variantDragon] = await PrintVariant.create([
    { printId: mesa._id, materialId: material._id, sku: 'SM-A', slug: 'soporte-mesa-pla-negro', color: 'Negro', colorSlug: 'negro', salePrice: 10, costPrice: 4, printTime: 60 },
    { printId: pared._id, materialId: material._id, sku: 'SP-A', slug: 'soporte-pared-pla-negro', color: 'Negro', colorSlug: 'negro', salePrice: 12, costPrice: 4, printTime: 60 },
    { printId: dragon._id, materialId: material._id, sku: 'FD-A', slug: 'figura-dragon-pla-verde', color: 'Verde', colorSlug: 'verde', salePrice: 15, costPrice: 5, printTime: 90 }
  ]);

  const customerRole = await Role.create({ name: 'USER' });
  const adminRole = await Role.create({ name: 'ADMIN' });
  const admin = await User.create({ email: 'admin@test.com', username: 'admin', passwordHash: 'hash', role: adminRole._id });
  const customer = await User.create({ email: 'ana@test.com', username: 'ana', passwordHash: 'hash', role: customerRole._id });
  tokenAdmin = signAccessToken(admin._id, adminRole._id).token;
  tokenCustomer = signAccessToken(customer._id, customerRole._id).token;

  const reviews = [
    [variantMesa._id, 5], [variantMesa._id, 4],
    [variantPared._id, 3], [variantPared._id, 3], [variantPared._id, 3],
    [variantDragon._id, 5]
  ].map(([variantId, rating]) => ({
    variantId,
    userId: new mongoose.Types.ObjectId(),
    rating,
    comment: 'Comentario de prueba'
  }));
  await VariantReview.create(reviews);

  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

test('la página de comentarios por impresión exige rol ADMIN', async () => {
  const { status } = await request('/api/reviews/prints/page', tokenCustomer);

  assert.equal(status, 403);
});

test('por defecto ordena por nombre y solo incluye impresiones con comentarios', async () => {
  const { body } = await request('/api/reviews/prints/page', tokenAdmin);

  assert.equal(body.data.total, 3);
  assert.deepEqual(body.data.items.map((print) => print.name), ['Figura dragón', 'Soporte mesa', 'Soporte pared']);
});

test('ordena por media de mayor a menor', async () => {
  const { body } = await request('/api/reviews/prints/page?sort=rating_desc', tokenAdmin);

  assert.deepEqual(body.data.items.map((print) => print.name), ['Figura dragón', 'Soporte mesa', 'Soporte pared']);
  assert.equal(body.data.items[1].ratingAverage, 4.5);
});

test('ordena por media de menor a mayor', async () => {
  const { body } = await request('/api/reviews/prints/page?sort=rating_asc', tokenAdmin);

  assert.deepEqual(body.data.items.map((print) => print.name), ['Soporte pared', 'Soporte mesa', 'Figura dragón']);
});

test('ordena por número de comentarios de mayor a menor', async () => {
  const { body } = await request('/api/reviews/prints/page?sort=reviews_desc', tokenAdmin);

  assert.deepEqual(body.data.items.map((print) => print.reviewCount), [3, 2, 1]);
  assert.equal(body.data.items[0].name, 'Soporte pared');
});

test('ordena por número de comentarios de menor a mayor', async () => {
  const { body } = await request('/api/reviews/prints/page?sort=reviews_asc', tokenAdmin);

  assert.deepEqual(body.data.items.map((print) => print.reviewCount), [1, 2, 3]);
  assert.equal(body.data.items[0].name, 'Figura dragón');
});

test('busca por nombre sin distinguir mayúsculas y el total respeta el filtro', async () => {
  const { body } = await request('/api/reviews/prints/page?search=SOPORTE&sort=reviews_desc&limit=1', tokenAdmin);

  assert.equal(body.data.total, 2);
  assert.equal(body.data.items.length, 1);
  assert.equal(body.data.items[0].name, 'Soporte pared');
});

test('pagina sobre el orden elegido', async () => {
  const { body } = await request('/api/reviews/prints/page?sort=rating_desc&limit=2&page=2', tokenAdmin);

  assert.equal(body.data.total, 3);
  assert.equal(body.data.page, 2);
  assert.deepEqual(body.data.items.map((print) => print.name), ['Soporte pared']);
});

test('un orden desconocido devuelve 400', async () => {
  const { status, body } = await request('/api/reviews/prints/page?sort=fecha', tokenAdmin);

  assert.equal(status, 400);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
});
