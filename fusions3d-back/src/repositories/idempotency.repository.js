const IdempotencyKey = require('../models/idempotency-key.model');

class IdempotencyRepository {
  async find(userId, key, session) {
    return IdempotencyKey.findOne({ userId, key }).session(session).lean();
  }

  async save({ userId, key, fingerprint, body }, session) {
    await IdempotencyKey.create([{ userId, key, fingerprint, body }], { session });
  }
}

module.exports = new IdempotencyRepository();
