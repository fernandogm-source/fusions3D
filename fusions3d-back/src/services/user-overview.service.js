const mongoose = require('mongoose');
const User = require('../models/user.model');
const Profile = require('../models/profile.model');
const Order = require('../models/order.model');
const VariantReview = require('../models/variant-review.model');
const VariantLike = require('../models/variant-like.model');
const RefreshToken = require('../models/refresh-token.model');
const CouponRedemption = require('../models/coupon-redemption.model');
require('../models/role.model');
require('../models/coupon.model');
require('../models/print.model');
require('../models/printVariant.model');
const { toOrderSummary } = require('./checkout.service');
const { AppError } = require('../utils/app.error');
const { getRefreshTokenMaxAge } = require('../utils/jwt.util');

const roundCurrency = (value) => Math.round(value * 100) / 100;

/** Ficha completa de un usuario para el panel: perfil, compras, actividad y sesiones. */
class UserOverviewService {
  async getOverview(userId) {
    const user = await User.findById(userId)
      .select('-passwordHash')
      .populate({ path: 'role', select: 'name' })
      .lean();

    if (!user) {
      throw new AppError('Usuario no encontrado', 404, 'USER_NOT_FOUND');
    }

    const id = new mongoose.Types.ObjectId(userId);
    const now = new Date();

    const [profile, ordersByStatus, recentOrders, reviewStats, recentReviews, likesCount, coupons, sessions] = await Promise.all([
      Profile.findOne({ userId: id }).lean(),
      Order.aggregate([
        { $match: { userId: id } },
        { $group: { _id: '$status', count: { $sum: 1 }, amount: { $sum: '$amount' }, lastAt: { $max: '$createdAt' } } }
      ]),
      Order.find({ userId: id }).sort({ createdAt: -1, _id: -1 }).limit(5).lean(),
      VariantReview.aggregate([
        { $match: { userId: id } },
        { $group: { _id: null, count: { $sum: 1 }, average: { $avg: '$rating' } } }
      ]),
      VariantReview.find({ userId: id })
        .sort({ createdAt: -1 })
        .limit(5)
        .populate({ path: 'variantId', select: 'sku color printId', populate: { path: 'printId', select: 'name slug' } })
        .lean(),
      VariantLike.countDocuments({ userId: id }),
      CouponRedemption.find({ userId: id, status: 'active' })
        .sort({ createdAt: -1 })
        .limit(10)
        .populate({ path: 'couponId', select: 'code' })
        .lean(),
      RefreshToken.find({ userId: id, revokedAt: null, expiresAt: { $gt: now } }).sort({ expiresAt: -1 }).lean()
    ]);

    const byStatus = Object.fromEntries(ordersByStatus.map((entry) => [entry._id, entry]));
    const refreshMaxAge = getRefreshTokenMaxAge();

    return {
      user: {
        _id: String(user._id),
        email: user.email,
        username: user.username,
        role: user.role?._id ? String(user.role._id) : user.role,
        roleName: user.role?.name ?? null,
        isActive: user.isActive,
        deletedAt: user.deletedAt,
        createdAt: user.createdAt,
        sessionsRevokedAt: user.sessionsRevokedAt ?? null
      },
      profile: profile
        ? { name: profile.name, phone: profile.phone, avatarUrl: profile.avatarUrl, addresses: profile.addresses ?? [] }
        : null,
      orders: {
        total: ordersByStatus.reduce((sum, entry) => sum + entry.count, 0),
        paid: byStatus.paid?.count ?? 0,
        pending: byStatus.pending?.count ?? 0,
        cancelled: byStatus.cancelled?.count ?? 0,
        totalSpent: roundCurrency(byStatus.paid?.amount ?? 0),
        averageOrder: byStatus.paid?.count ? roundCurrency(byStatus.paid.amount / byStatus.paid.count) : 0,
        lastOrderAt: ordersByStatus.reduce((last, entry) => (!last || entry.lastAt > last ? entry.lastAt : last), null),
        recent: recentOrders.map(toOrderSummary)
      },
      reviews: {
        count: reviewStats[0]?.count ?? 0,
        average: reviewStats[0] ? roundCurrency(reviewStats[0].average) : 0,
        recent: recentReviews.map((review) => ({
          id: String(review._id),
          rating: review.rating,
          comment: review.comment,
          createdAt: review.createdAt,
          printName: review.variantId?.printId?.name ?? null,
          printId: review.variantId?.printId?._id ? String(review.variantId.printId._id) : null,
          color: review.variantId?.color ?? null
        }))
      },
      likesCount,
      coupons: coupons.map((redemption) => ({
        code: redemption.couponId?.code ?? null,
        discount: redemption.discount,
        orderId: String(redemption.orderId),
        usedAt: redemption.createdAt
      })),
      sessions: {
        active: sessions.length,
        items: sessions.map((session) => ({
          // El token no guarda su fecha de emisión: se deduce de la caducidad.
          issuedAt: new Date(session.expiresAt.getTime() - refreshMaxAge),
          expiresAt: session.expiresAt
        }))
      }
    };
  }
}

module.exports = new UserOverviewService();
