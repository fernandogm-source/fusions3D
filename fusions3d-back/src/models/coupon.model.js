const mongoose = require('mongoose');

const couponSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 3,
      maxlength: 30
    },
    description: {
      type: String,
      trim: true,
      maxlength: 200,
      default: ''
    },
    // `percent`: porcentaje sobre el subtotal; `fixed`: importe fijo en euros.
    type: {
      type: String,
      enum: ['percent', 'fixed'],
      required: true
    },
    value: {
      type: Number,
      required: true,
      min: 0
    },
    // Importe mínimo del carrito para poder usarlo.
    minOrderAmount: {
      type: Number,
      min: 0,
      default: 0
    },
    // Tope del descuento en los cupones de porcentaje (null = sin tope).
    maxDiscount: {
      type: Number,
      min: 0,
      default: null
    },
    startsAt: {
      type: Date,
      default: null
    },
    expiresAt: {
      type: Date,
      default: null
    },
    // Usos totales permitidos (null = ilimitados).
    maxUses: {
      type: Number,
      min: 1,
      default: null
    },
    usesCount: {
      type: Number,
      min: 0,
      default: 0
    },
    maxUsesPerUser: {
      type: Number,
      min: 1,
      default: 1
    },
    isActive: {
      type: Boolean,
      default: true
    },
    deletedAt: {
      type: Date,
      default: null
    }
  },
  {
    collection: 'coupons',
    versionKey: false,
    timestamps: true
  }
);

couponSchema.index({ code: 1 }, { unique: true });

module.exports = mongoose.model('Coupon', couponSchema);
