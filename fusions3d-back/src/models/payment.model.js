const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
  {
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
      unique: true
    },
    amount: {
      type: Number,
      required: true,
      min: 0
    },
    status: {
      type: String,
      enum: ['pending', 'paid', 'cancelled'],
      default: 'pending'
    },
    stripePaymentIntentId: {
      type: String,
      trim: true
    },
    idempotencyKey: {
      type: String,
      trim: true
    },
    intentAttempts: {
      type: Number,
      default: 0,
      min: 0
    }
  },
  {
    collection: 'payments',
    versionKey: false,
    timestamps: true
  }
);

paymentSchema.index({ stripePaymentIntentId: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('Payment', paymentSchema);
