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
const Cart = require('../../src/models/cart.model');
const CartItem = require('../../src/models/cart-item.model');
const IdempotencyKey = require('../../src/models/idempotency-key.model');
const cartRepository = require('../../src/repositories/cart.repository');

let mongod;
let server;
let baseUrl;
let token;
let adminToken;
let variantA;
let variantB;
let hiddenVariant;

async function seed() {
  const categoria = await Category.create({ name: 'Hogar', slug: 'hogar', status: 'published', isActive: true });
  const material = await Material.create({ name: 'PLA', slug: 'pla', isActive: true });

  const soporte = await Print.create({
    name: 'Soporte', slug: 'soporte', description: 'Soporte', categoryId: categoria._id,
    status: 'published', isActive: true
  });
  const borrador = await Print.create({
    name: 'Borrador', slug: 'borrador', description: 'Borrador', categoryId: categoria._id,
    status: 'draft', isActive: true
  });

  [variantA, variantB] = await PrintVariant.create([
    { printId: soporte._id, materialId: material._id, sku: 'SOP-A', slug: 'soporte-pla-negro', color: 'Negro', colorSlug: 'negro', salePrice: 10, costPrice: 4, printTime: 60 },
    { printId: soporte._id, materialId: material._id, sku: 'SOP-B', slug: 'soporte-petg-azul', color: 'Azul', colorSlug: 'azul', salePrice: 12, costPrice: 4, printTime: 60 }
  ]);
  hiddenVariant = await PrintVariant.create({
    printId: borrador._id, materialId: material._id, sku: 'BOR-A', slug: 'borrador-pla-gris', color: 'Gris', colorSlug: 'gris', salePrice: 5, costPrice: 1, printTime: 10
  });

  await Image.create([
    { entityType: 'Print', entityId: soporte._id, imageUrl: 'https://img.test/secundaria.jpg', altText: 'Secundaria', position: 1, isCover: false, status: 'published', isActive: true },
    { entityType: 'Print', entityId: soporte._id, imageUrl: 'https://img.test/portada.jpg', altText: 'Portada', position: 0, isCover: true, status: 'published', isActive: true }
  ]);

  const role = await Role.create({ name: 'USER' });
  const user = await User.create({ email: 'ana@test.com', username: 'ana', passwordHash: 'hash', role: role._id });
  const adminRole = await Role.create({ name: 'ADMIN' });
  const admin = await User.create({ email: 'admin@test.com', username: 'admin', passwordHash: 'hash', role: adminRole._id });
  adminToken = signAccessToken(admin._id, adminRole._id).token;

  token = signAccessToken(user._id, role._id).token;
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

before(async () => {
  mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongod.getUri('fusions3d-test'));
  await Promise.all([
    Print.createIndexes(),
    PrintVariant.createIndexes(),
    CartItem.createIndexes(),
    Cart.createIndexes(),
    IdempotencyKey.createIndexes(),
    User.createIndexes()
  ]);
  await seed();

  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api/cart`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

test('consultar el carrito sin sesión devuelve 401', async () => {
  const { status, body } = await request('GET', '/');

  assert.equal(status, 401);
  assert.equal(body.error.code, 'AUTHENTICATION_REQUIRED');
});

test('un admin no puede usar el carrito', async () => {
  const read = await request('GET', '/', adminToken);
  const add = await request('POST', '/items', adminToken, { variantId: String(variantA._id) });

  assert.equal(read.status, 403);
  assert.equal(read.body.error.code, 'FORBIDDEN');
  assert.equal(add.status, 403);
  assert.equal(await CartItem.countDocuments({}), 0);
});

test('añadir una variante con id inválido devuelve 400', async () => {
  const { status, body } = await request('POST', '/items', token, { variantId: 'no-valido' });

  assert.equal(status, 400);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
});

test('añadir una variante inexistente o de impresión no publicada devuelve 404', async () => {
  const hidden = await request('POST', '/items', token, { variantId: String(hiddenVariant._id) });
  assert.equal(hidden.status, 404);
  assert.equal(hidden.body.error.code, 'VARIANT_NOT_FOUND');

  const missing = await request('POST', '/items', token, { variantId: new mongoose.Types.ObjectId().toString() });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'VARIANT_NOT_FOUND');
});

test('añadir una variante nueva la inserta con quantity 1 y actualiza totales', async () => {
  const { status, body } = await request('POST', '/items', token, { variantId: String(variantA._id) });

  assert.equal(status, 200);
  assert.equal(body.data.items.length, 1);
  assert.equal(body.data.items[0].quantity, 1);
  assert.equal(body.data.items[0].totalPrice, 10);
  assert.equal(body.data.items[0].cover.imageUrl, 'https://img.test/portada.jpg');
  assert.equal(body.data.items[0].printName, 'Soporte');
  assert.equal(body.data.totalItems, 1);
  assert.equal(body.data.totalPrice, 10);
});

test('añadir la misma variante suma 1 a quantity sin crear otra línea', async () => {
  const { body } = await request('POST', '/items', token, { variantId: String(variantA._id) });

  assert.equal(body.data.items.length, 1);
  assert.equal(body.data.items[0].quantity, 2);
  assert.equal(body.data.items[0].totalPrice, 20);
  assert.equal(body.data.totalItems, 2);
  assert.equal(body.data.totalPrice, 20);
  assert.equal(await CartItem.countDocuments({}), 1);
});

test('añadir otra variante calcula los totales del carrito', async () => {
  const { body } = await request('POST', '/items', token, { variantId: String(variantB._id) });

  assert.equal(body.data.items.length, 2);
  assert.equal(body.data.totalItems, 3);
  assert.equal(body.data.totalPrice, 32);
});

test('el botón + incrementa la cantidad y recalcula el total de la línea', async () => {
  const { status, body } = await request('PATCH', `/items/${variantA._id}`, token, { action: 'increment' });
  const line = body.data.items.find((item) => item.variantId === String(variantA._id));

  assert.equal(status, 200);
  assert.equal(line.quantity, 3);
  assert.equal(line.totalPrice, 30);
  assert.equal(body.data.totalItems, 4);
  assert.equal(body.data.totalPrice, 42);
});

test('el botón - decrementa la cantidad', async () => {
  const { status, body } = await request('PATCH', `/items/${variantA._id}`, token, { action: 'decrement' });
  const line = body.data.items.find((item) => item.variantId === String(variantA._id));

  assert.equal(status, 200);
  assert.equal(line.quantity, 2);
  assert.equal(body.data.totalPrice, 32);
});

test('el precio se recalcula con el precio actual de la variante', async () => {
  await PrintVariant.updateOne({ _id: variantA._id }, { salePrice: 15 });

  const { body } = await request('GET', '/', token);
  const line = body.data.items.find((item) => item.variantId === String(variantA._id));

  assert.equal(line.unitPrice, 15);
  assert.equal(line.totalPrice, 30);
  assert.equal(body.data.totalPrice, 42);

  await PrintVariant.updateOne({ _id: variantA._id }, { salePrice: 10 });
});

test('una variante despublicada se oculta y no cuenta en los totales', async () => {
  await PrintVariant.updateOne({ _id: variantB._id }, { isActive: false });
  try {
    const { body } = await request('GET', '/', token);

    assert.deepEqual(body.data.items.map((item) => item.variantId), [String(variantA._id)]);
    assert.equal(body.data.totalItems, 2);
    assert.equal(body.data.totalPrice, 20);
  } finally {
    await PrintVariant.updateOne({ _id: variantB._id }, { isActive: true });
  }
});

test('el botón - en cantidad 1 elimina la línea', async () => {
  await request('PATCH', `/items/${variantA._id}`, token, { action: 'decrement' });
  const { status, body } = await request('PATCH', `/items/${variantA._id}`, token, { action: 'decrement' });

  assert.equal(status, 200);
  assert.deepEqual(body.data.items.map((item) => item.variantId), [String(variantB._id)]);
  assert.equal(body.data.totalItems, 1);
  assert.equal(body.data.totalPrice, 12);
});

test('eliminar una línea la quita del carrito', async () => {
  await request('POST', '/items', token, { variantId: String(variantA._id) });

  const { status, body } = await request('DELETE', `/items/${variantA._id}`, token);

  assert.equal(status, 200);
  assert.deepEqual(body.data.items.map((item) => item.variantId), [String(variantB._id)]);
  assert.equal(body.data.totalPrice, 12);
});

test('eliminar una línea que no está en el carrito devuelve 404', async () => {
  const { status, body } = await request('DELETE', `/items/${variantA._id}`, token);

  assert.equal(status, 404);
  assert.equal(body.error.code, 'CART_ITEM_NOT_FOUND');
});

test('vaciar el carrito elimina todas las líneas y pone los totales a 0', async () => {
  await request('POST', '/items', token, { variantId: String(variantA._id) });

  const { status, body } = await request('DELETE', '/', token);

  assert.equal(status, 200);
  assert.deepEqual(body.data.items, []);
  assert.equal(body.data.totalItems, 0);
  assert.equal(body.data.totalPrice, 0);
  assert.equal(await CartItem.countDocuments({}), 0);
});

test('el carrito se guarda en base de datos por usuario', async () => {
  await request('POST', '/items', token, { variantId: String(variantB._id) });

  const cart = await Cart.findOne({}).lean();
  const line = await CartItem.findOne({}).lean();

  assert.equal(await Cart.countDocuments({}), 1);
  assert.equal(cart.totalItems, 1);
  assert.equal(cart.totalPrice, 12);
  assert.equal(line.quantity, 1);
  assert.equal(line.totalPrice, 12);
});

test('una operación que modifica sin Idempotency-Key devuelve 400', async () => {
  const response = await fetch(`${baseUrl}/items`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ variantId: String(variantA._id) })
  });
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.error.code, 'IDEMPOTENCY_KEY_REQUIRED');
});

test('una Idempotency-Key que no es un UUID devuelve 400', async () => {
  const { status, body } = await request('POST', '/items', token, { variantId: String(variantA._id) }, { 'Idempotency-Key': 'no-uuid' });

  assert.equal(status, 400);
  assert.equal(body.error.code, 'IDEMPOTENCY_KEY_INVALID');
});

test('repetir la misma clave devuelve la misma respuesta sin sumar de nuevo', async () => {
  await request('DELETE', '/', token);
  const key = randomUUID();

  const first = await request('POST', '/items', token, { variantId: String(variantA._id) }, { 'Idempotency-Key': key });
  const second = await request('POST', '/items', token, { variantId: String(variantA._id) }, { 'Idempotency-Key': key });

  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.deepEqual(second.body, first.body);
  assert.equal(second.body.data.items[0].quantity, 1);
  assert.equal(await CartItem.countDocuments({}), 1);
});

test('reutilizar una clave con otro cuerpo devuelve 422', async () => {
  const key = randomUUID();
  await request('PATCH', `/items/${variantA._id}`, token, { action: 'increment' }, { 'Idempotency-Key': key });

  const { status, body } = await request('PATCH', `/items/${variantA._id}`, token, { action: 'decrement' }, { 'Idempotency-Key': key });

  assert.equal(status, 422);
  assert.equal(body.error.code, 'IDEMPOTENCY_KEY_REUSED');
});

test('10 peticiones concurrentes con la misma clave suman una sola vez', async () => {
  await request('DELETE', '/', token);
  const key = randomUUID();

  const responses = await Promise.all(
    Array.from({ length: 10 }, () => request('POST', '/items', token, { variantId: String(variantA._id) }, { 'Idempotency-Key': key }))
  );

  assert.ok(responses.every((response) => response.status === 200));
  assert.equal(await CartItem.countDocuments({}), 1);
  assert.equal((await CartItem.findOne({}).lean()).quantity, 1);
  assert.equal(await IdempotencyKey.countDocuments({ key }), 1);
});

test('10 peticiones concurrentes con claves distintas suman 10 sin perder ninguna', async () => {
  await request('DELETE', '/', token);

  const responses = await Promise.all(
    Array.from({ length: 10 }, () => request('POST', '/items', token, { variantId: String(variantA._id) }))
  );

  assert.ok(responses.every((response) => response.status === 200));
  assert.equal((await CartItem.findOne({}).lean()).quantity, 10);

  const cart = await Cart.findOne({}).lean();
  assert.equal(cart.totalItems, 10);
  assert.equal(cart.totalPrice, 100);
});

test('10 decrementos concurrentes sobre cantidad 1 eliminan la línea una sola vez', async () => {
  await request('DELETE', '/', token);
  await request('POST', '/items', token, { variantId: String(variantA._id) });

  const responses = await Promise.all(
    Array.from({ length: 10 }, () => request('PATCH', `/items/${variantA._id}`, token, { action: 'decrement' }))
  );

  assert.equal(responses.filter((response) => response.status === 200).length, 1);
  assert.equal(responses.filter((response) => response.status === 404).length, 9);
  assert.equal(await CartItem.countDocuments({}), 0);
  assert.equal((await Cart.findOne({}).lean()).totalItems, 0);
});

test('GET devuelve la versión actual del carrito', async () => {
  await request('DELETE', '/', token);

  const { body } = await request('GET', '/', token);

  assert.equal(typeof body.data.version, 'number');
});

test('una mutación con versión obsoleta se rechaza con 409 y no cambia el carrito', async () => {
  await request('DELETE', '/', token);
  await request('POST', '/items', token, { variantId: String(variantA._id) });
  const { body: before } = await request('GET', '/', token);
  const version = before.data.version;

  const updated = await request('PATCH', `/items/${variantA._id}`, token, { action: 'increment' }, { 'If-Match': String(version) });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.version, version + 1);

  const stale = await request('PATCH', `/items/${variantA._id}`, token, { action: 'increment' }, { 'If-Match': String(version) });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.error.code, 'CART_OUTDATED');
  assert.equal((await CartItem.findOne({}).lean()).quantity, 2);
});

test('una línea eliminada en otro lugar devuelve su error concreto aunque la versión sea obsoleta', async () => {
  await request('DELETE', '/', token);
  await request('POST', '/items', token, { variantId: String(variantA._id) });
  const { body: before } = await request('GET', '/', token);

  await request('DELETE', `/items/${variantA._id}`, token);
  const { status, body } = await request('PATCH', `/items/${variantA._id}`, token, { action: 'increment' }, { 'If-Match': String(before.data.version) });

  assert.equal(status, 404);
  assert.equal(body.error.code, 'CART_ITEM_NOT_FOUND');
  assert.equal(await CartItem.countDocuments({}), 0);
});

test('repetir una clave ya aplicada devuelve la respuesta guardada aunque la versión haya cambiado', async () => {
  await request('DELETE', '/', token);
  const { body: before } = await request('GET', '/', token);
  const key = randomUUID();

  const first = await request('POST', '/items', token, { variantId: String(variantA._id) }, { 'Idempotency-Key': key, 'If-Match': String(before.data.version) });
  await request('POST', '/items', token, { variantId: String(variantB._id) });
  const replay = await request('POST', '/items', token, { variantId: String(variantA._id) }, { 'Idempotency-Key': key, 'If-Match': String(before.data.version) });

  assert.equal(replay.status, 200);
  assert.deepEqual(replay.body, first.body);
  assert.equal((await CartItem.findOne({ variantId: variantA._id }).lean()).quantity, 1);
});

test('dos mutaciones concurrentes con la misma versión: solo una se aplica', async () => {
  await request('DELETE', '/', token);
  const { body: before } = await request('GET', '/', token);
  const version = String(before.data.version);

  const responses = await Promise.all([
    request('POST', '/items', token, { variantId: String(variantA._id) }, { 'If-Match': version }),
    request('POST', '/items', token, { variantId: String(variantA._id) }, { 'If-Match': version })
  ]);

  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
  assert.equal((await CartItem.findOne({}).lean()).quantity, 1);
});

test('una cabecera If-Match que no es un número devuelve 400', async () => {
  const { status, body } = await request('POST', '/items', token, { variantId: String(variantA._id) }, { 'If-Match': 'abc' });

  assert.equal(status, 400);
  assert.equal(body.error.code, 'CART_VERSION_INVALID');
});

test('un fallo a mitad de la transacción no deja líneas ni clave guardadas', async () => {
  await request('DELETE', '/', token);
  const key = randomUUID();
  const originalSaveTotals = cartRepository.saveTotals;

  cartRepository.saveTotals = async () => {
    throw new Error('fallo forzado');
  };
  try {
    const { status } = await request('POST', '/items', token, { variantId: String(variantA._id) }, { 'Idempotency-Key': key });
    assert.equal(status, 500);
  } finally {
    cartRepository.saveTotals = originalSaveTotals;
  }

  assert.equal(await CartItem.countDocuments({}), 0);
  assert.equal(await IdempotencyKey.countDocuments({ key }), 0);

  const retry = await request('POST', '/items', token, { variantId: String(variantA._id) }, { 'Idempotency-Key': key });
  assert.equal(retry.status, 200);
  assert.equal(retry.body.data.items[0].quantity, 1);
});
