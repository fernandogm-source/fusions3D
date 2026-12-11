const Coupon = require('../models/coupon.model');
const CouponRedemption = require('../models/coupon-redemption.model');

class CouponRepository {
  async countPage(filter) {
    return Coupon.countDocuments(filter);
  }

  async findPage(filter, { skip, limit, sort }) {
    return Coupon.find(filter).sort(sort).skip(skip).limit(limit).lean();
  }

  async findAll() {
    return Coupon.find({ deletedAt: null }).sort({ code: 1 }).lean();
  }

  async findById(id) {
    return Coupon.findOne({ _id: id, deletedAt: null }).lean();
  }

  async findByIdWithDeleted(id) {
    return Coupon.findById(id).lean();
  }

  async findByCode(code, session = null) {
    return Coupon.findOne({ code: code.toUpperCase(), deletedAt: null }).session(session).lean();
  }

  async existsByCode(code, excludeId) {
    const filter = { code: code.toUpperCase() };
    if (excludeId) filter._id = { $ne: excludeId };
    return Coupon.exists(filter);
  }

  async create(data) {
    const coupon = await Coupon.create(data);
    return coupon.toObject();
  }

  async updateById(id, data) {
    return Coupon.findOneAndUpdate({ _id: id, deletedAt: null }, data, { new: true, runValidators: true }).lean();
  }

  async setActiveById(id, isActive) {
    return Coupon.findOneAndUpdate({ _id: id }, { isActive }, { new: true, runValidators: true }).lean();
  }

  async softDelete(id) {
    return Coupon.findOneAndUpdate(
      { _id: id, deletedAt: null },
      { deletedAt: new Date(), isActive: false },
      { new: true, runValidators: true }
    ).lean();
  }

  async restoreById(id) {
    return Coupon.findOneAndUpdate(
      { _id: id, deletedAt: { $ne: null } },
      { deletedAt: null },
      { new: true, runValidators: true }
    ).lean();
  }

  /**
   * Suma un uso solo si quedan usos disponibles. La condición y el incremento son una única
   * operación atómica: dos compras simultáneas no pueden superar `maxUses`.
   */
  async incrementUses(couponId, session) {
    return Coupon.findOneAndUpdate(
      {
        _id: couponId,
        $or: [{ maxUses: null }, { $expr: { $lt: ['$usesCount', '$maxUses'] } }]
      },
      { $inc: { usesCount: 1 } },
      { new: true, session }
    ).lean();
  }

  async decrementUses(couponId, session) {
    await Coupon.updateOne({ _id: couponId, usesCount: { $gt: 0 } }, { $inc: { usesCount: -1 } }, { session });
  }

  async countActiveRedemptions(couponId, userId, session = null) {
    return CouponRedemption.countDocuments({ couponId, userId, status: 'active' }).session(session);
  }

  async createRedemption(data, session) {
    await CouponRedemption.create([data], { session });
  }

  /** Libera el uso del cupón de un pedido. Devuelve el uso liberado o null si no había ninguno activo. */
  async releaseRedemption(orderId, session) {
    return CouponRedemption.findOneAndUpdate(
      { orderId, status: 'active' },
      { $set: { status: 'released' } },
      { new: true, session }
    ).lean();
  }

  /** Usos activos y descuento total concedido por cupón. */
  async statsByCoupon(couponIds) {
    return CouponRedemption.aggregate([
      { $match: { couponId: { $in: couponIds }, status: 'active' } },
      { $group: { _id: '$couponId', redemptions: { $sum: 1 }, totalDiscount: { $sum: '$discount' } } }
    ]);
  }
}

module.exports = new CouponRepository();
