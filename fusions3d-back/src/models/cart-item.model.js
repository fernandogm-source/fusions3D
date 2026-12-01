const mongoose = require('mongoose');

const cartItemSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    variantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PrintVariant',
      required: true
    },
    quantity: {
      type: Number,
      default: 1,
      min: 1
    },
    totalPrice: {
      type: Number,
      default: 0,
      min: 0
    }
  },
  {
    collection: 'cart_items',
    versionKey: false,
    timestamps: true
  }
);

cartItemSchema.index({ userId: 1, variantId: 1 }, { unique: true });

module.exports = mongoose.model('CartItem', cartItemSchema);
