const mongoose = require('mongoose');

/** Uso de un cupón en un pedido. Si el pedido se cancela, el uso se libera (`released`). */
const couponRedemptionSchema = new mongoose.Schema(
  {
    couponId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Coupon',
      required: true
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
      unique: true
    },
    discount: {
      type: Number,
      required: true,
      min: 0
    },
    status: {
      type: String,
      enum: ['active', 'released'],
      default: 'active'
    }
  },
  {
    collection: 'coupon_redemptions',
    versionKey: false,
    timestamps: true
  }
);

couponRedemptionSchema.index({ couponId: 1, userId: 1, status: 1 });

module.exports = mongoose.model('CouponRedemption', couponRedemptionSchema);
