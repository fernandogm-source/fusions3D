const crypto = require('crypto');
const mongoose = require('mongoose');

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/** Estados de preparación y envío de un pedido pagado, en orden. */
const FULFILLMENT_STATUSES = ['unfulfilled', 'printing', 'shipped', 'delivered'];

function generateOrderCode() {
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  }
  return `F3D-${code}`;
}

/** Copia de la dirección en el momento de la compra: no cambia si el cliente edita su perfil. */
const shippingAddressSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, required: true },
    phone: { type: String, trim: true, default: null },
    street: { type: String, trim: true, required: true },
    city: { type: String, trim: true, required: true },
    state: { type: String, trim: true, default: '' },
    postalCode: { type: String, trim: true, required: true },
    country: { type: String, trim: true, required: true }
  },
  { _id: false }
);

const statusHistorySchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['payment', 'fulfillment'], required: true },
    status: { type: String, required: true },
    at: { type: Date, default: Date.now },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    note: { type: String, trim: true, maxlength: 500, default: null }
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    code: {
      type: String,
      default: generateOrderCode,
      required: true,
      trim: true
    },
    // Total antes del descuento. En pedidos antiguos no existe y equivale a `amount`.
    subtotal: {
      type: Number,
      min: 0
    },
    discount: {
      type: Number,
      min: 0,
      default: 0
    },
    couponId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Coupon',
      default: null
    },
    couponCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: null
    },
    // Importe a pagar (subtotal - descuento), IVA incluido.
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
    fulfillmentStatus: {
      type: String,
      enum: FULFILLMENT_STATUSES,
      default: 'unfulfilled'
    },
    shippingAddress: {
      type: shippingAddressSchema,
      default: null
    },
    trackingNumber: {
      type: String,
      trim: true,
      maxlength: 100,
      default: null
    },
    carrier: {
      type: String,
      trim: true,
      maxlength: 100,
      default: null
    },
    adminNotes: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: ''
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: []
    }
  },
  {
    collection: 'orders',
    versionKey: false,
    timestamps: true
  }
);

orderSchema.index({ code: 1 }, { unique: true });
orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ status: 1, fulfillmentStatus: 1, createdAt: -1 });

module.exports = mongoose.model('Order', orderSchema);
module.exports.FULFILLMENT_STATUSES = FULFILLMENT_STATUSES;
