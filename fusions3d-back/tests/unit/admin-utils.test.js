const { test } = require('node:test');
const assert = require('node:assert/strict');
const { calculateDiscount } = require('../../src/services/coupon.service');
const { sanitize, diff } = require('../../src/services/audit.service');
const { buildSort, toPage, toSkipLimit } = require('../../src/utils/pagination.util');
const { vatBreakdown } = require('../../src/services/invoice-pdf.service');
const { bucketKeys } = require('../../src/services/stats.service');

test('calculateDiscount aplica porcentaje con tope e importe fijo sin superar el subtotal', () => {
  assert.equal(calculateDiscount({ type: 'percent', value: 10 }, 33.33), 3.33);
  assert.equal(calculateDiscount({ type: 'percent', value: 50, maxDiscount: 8 }, 20), 8);
  assert.equal(calculateDiscount({ type: 'fixed', value: 5 }, 20), 5);
  assert.equal(calculateDiscount({ type: 'fixed', value: 50 }, 20), 20);
});

test('sanitize elimina contraseñas y tokens y convierte fechas e ids a texto', () => {
  const date = new Date('2026-01-01T00:00:00Z');
  const result = sanitize({ email: 'a@b.c', passwordHash: 'x', password: 'y', nested: { token: 'z', at: date } });
  assert.deepEqual(result, { email: 'a@b.c', nested: { at: '2026-01-01T00:00:00.000Z' } });
});

test('diff deja solo los campos que cambian e ignora ausente frente a vacío', () => {
  const changes = diff({ name: 'A', slug: 'a', images: undefined }, { name: 'B', slug: 'a', images: [] });
  assert.deepEqual(changes, { before: { name: 'A' }, after: { name: 'B' } });
});

test('utilidades de paginación', () => {
  assert.deepEqual(toSkipLimit(3, 10), { skip: 20, limit: 10 });
  assert.deepEqual(buildSort('name', 'desc'), { name: -1, _id: -1 });
  assert.equal(toPage([], 21, 1, 10).totalPages, 3);
});

test('vatBreakdown separa base e IVA del 21 % de un total con IVA incluido', () => {
  assert.deepEqual(vatBreakdown(121), { base: 100, vat: 21 });
  const { base, vat } = vatBreakdown(12);
  assert.equal(Math.round((base + vat) * 100) / 100, 12);
});

test('bucketKeys genera todos los días del periodo sin huecos', () => {
  const to = new Date('2026-03-10T12:00:00Z');
  const from = new Date('2026-03-03T12:00:00Z');
  const keys = bucketKeys(from, to, 'day');
  assert.equal(keys[0], '2026-03-03');
  assert.equal(keys.at(-1), '2026-03-10');
  assert.equal(keys.length, 8);
  assert.deepEqual(bucketKeys(new Date('2026-01-15T12:00:00Z'), to, 'month'), ['2026-01', '2026-02', '2026-03']);
});
