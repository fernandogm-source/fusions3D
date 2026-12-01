const crypto = require('crypto');
const { AppError } = require('../utils/app.error');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireIdempotencyKey(req, _res, next) {
  const key = req.get('Idempotency-Key');

  if (!key) {
    return next(new AppError('Falta la cabecera Idempotency-Key', 400, 'IDEMPOTENCY_KEY_REQUIRED'));
  }

  if (!UUID_PATTERN.test(key)) {
    return next(new AppError('Idempotency-Key debe ser un UUID', 400, 'IDEMPOTENCY_KEY_INVALID'));
  }

  const fingerprint = crypto
    .createHash('sha256')
    .update(JSON.stringify({ method: req.method, path: req.path, body: req.body ?? null }))
    .digest('hex');

  const ifMatch = req.get('If-Match');
  let expectedVersion;
  if (ifMatch !== undefined) {
    if (!/^\d+$/.test(ifMatch)) {
      return next(new AppError('If-Match debe ser la versión del carrito', 400, 'CART_VERSION_INVALID'));
    }
    expectedVersion = Number(ifMatch);
  }

  req.idempotency = { key, fingerprint, expectedVersion };
  next();
}

module.exports = { requireIdempotencyKey };
