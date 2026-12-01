const mongoose = require('mongoose');

const idempotencyKeySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    key: {
      type: String,
      required: true,
      maxlength: 64
    },
    fingerprint: {
      type: String,
      required: true
    },
    body: {
      type: mongoose.Schema.Types.Mixed,
      required: true
    },
    createdAt: {
      type: Date,
      default: Date.now,
      expires: 60 * 60 * 24
    }
  },
  {
    collection: 'idempotency_keys',
    versionKey: false
  }
);

idempotencyKeySchema.index({ userId: 1, key: 1 }, { unique: true });

module.exports = mongoose.model('IdempotencyKey', idempotencyKeySchema);
