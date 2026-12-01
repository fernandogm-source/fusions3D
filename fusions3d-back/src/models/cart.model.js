const mongoose = require('mongoose');

const cartSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true
    },
    totalItems: {
      type: Number,
      default: 0,
      min: 0
    },
    totalPrice: {
      type: Number,
      default: 0,
      min: 0
    },
    version: {
      type: Number,
      default: 0,
      min: 0
    }
  },
  {
    collection: 'carts',
    versionKey: false,
    timestamps: true
  }
);

module.exports = mongoose.model('Cart', cartSchema);
