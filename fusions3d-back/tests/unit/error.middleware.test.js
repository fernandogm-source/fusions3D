const { test } = require('node:test');
const assert = require('node:assert/strict');
const { errorHandler } = require('../../src/middlewares/error.middleware');

function duplicateError({ fields, index, value }) {
  const error = new Error(
    `E11000 duplicate key error collection: fusions3d.orders index: ${index} dup key: ${JSON.stringify(value)}`
  );
  error.code = 11000;
  if (fields) error.keyPattern = Object.fromEntries(fields.map((field) => [field, 1]));
  if (value !== undefined) error.keyValue = value;
  return error;
}

function call(error) {
  const res = {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };

  const originalError = console.error;
  console.error = () => {};
  try {
    errorHandler(error, {}, res, () => {});
  } finally {
    console.error = originalError;
  }

  return res;
}

function withEnv(name, value, operation) {
  const previous = process.env[name];
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
  try {
    return operation();
  } finally {
    if (previous === undefined) delete process.env[name];
    else process.env[name] = previous;
  }
}

test('un duplicado por userId devuelve 409 y dice qué campo chocó', () => {
  const res = call(
    duplicateError({ fields: ['userId'], index: 'userId_1', value: { userId: '507f1f77bcf86cd799439011' } })
  );

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, 'DUPLICATE_USERID');
  assert.match(res.body.error.message, /\(userId\)$/);
});

test('un duplicado por code devuelve DUPLICATE_CODE', () => {
  const res = call(duplicateError({ fields: ['code'], index: 'code_1', value: { code: 'F3D-AAAA1111' } }));

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.error.code, 'DUPLICATE_CODE');
  assert.match(res.body.error.message, /\(code\)$/);
});

test('sin keyPattern se usa el nombre del índice del mensaje de Mongo', () => {
  const res = call(duplicateError({ index: 'orderId_1' }));

  assert.equal(res.body.error.code, 'DUPLICATE_KEY');
  assert.match(res.body.error.message, /\(orderId_1\)$/);
});

test('el error de duplicado no añade details ni expone el valor duplicado', () => {
  const res = withEnv('NODE_ENV', 'development', () =>
    call(duplicateError({ fields: ['userId'], index: 'userId_1', value: { userId: 'user-1' } }))
  );

  assert.equal(res.body.error.details, undefined);
  assert.ok(!JSON.stringify(res.body).includes('user-1'));
});

test('un error de dominio conserva su código y mensaje', () => {
  const error = new Error('El carrito está vacío');
  error.statusCode = 400;
  error.code = 'CART_EMPTY';

  const res = call(error);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.error.code, 'CART_EMPTY');
  assert.equal(res.body.error.message, 'El carrito está vacío');
});

test('un error de autenticación de Stripe se devuelve como 502 sin el mensaje de Stripe', () => {
  const Stripe = require('stripe');
  const res = call(new Stripe.errors.StripeAuthenticationError({ message: 'Invalid API Key provided: sk_test_***', statusCode: 401 }));

  assert.equal(res.statusCode, 502);
  assert.equal(res.body.error.code, 'PAYMENT_PROVIDER_ERROR');
  assert.ok(!res.body.error.message.includes('sk_test'));
});

test('una tarjeta rechazada por Stripe se devuelve como 402 PAYMENT_DECLINED', () => {
  const Stripe = require('stripe');
  const res = call(new Stripe.errors.StripeCardError({ message: 'Your card was declined.', code: 'card_declined' }));

  assert.equal(res.statusCode, 402);
  assert.equal(res.body.error.code, 'PAYMENT_DECLINED');
});
