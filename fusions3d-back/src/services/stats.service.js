const Order = require('../models/order.model');
const OrderItem = require('../models/order-item.model');
const User = require('../models/user.model');
const Role = require('../models/role.model');
const Print = require('../models/print.model');
const PrintVariant = require('../models/printVariant.model');
const Category = require('../models/category.model');
const Material = require('../models/material.model');
const VariantReview = require('../models/variant-review.model');
const CouponRedemption = require('../models/coupon-redemption.model');
require('../models/coupon.model');

const TIMEZONE = 'Europe/Madrid';
const DAY_MS = 24 * 60 * 60 * 1000;

const RANGES = {
  '7d': { days: 7, unit: 'day' },
  '30d': { days: 30, unit: 'day' },
  '90d': { days: 90, unit: 'day' },
  '12m': { days: 365, unit: 'month' }
};

const roundCurrency = (value) => Math.round((value ?? 0) * 100) / 100;

const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

/** Variación porcentual respecto al periodo anterior (null si antes era 0: no hay con qué comparar). */
function change(current, previous) {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/** Claves de todos los días (o meses) del periodo, para que la gráfica no tenga huecos. */
function bucketKeys(from, to, unit) {
  const keys = new Set();
  for (let time = from.getTime(); time <= to.getTime(); time += DAY_MS) {
    const key = dayKey.format(new Date(time));
    keys.add(unit === 'month' ? key.slice(0, 7) : key);
  }
  keys.add(unit === 'month' ? dayKey.format(to).slice(0, 7) : dayKey.format(to));
  return [...keys];
}

/** Métricas del panel de inicio. Todo se calcula con agregaciones en MongoDB. */
class StatsService {
  async getDashboard({ range }) {
    const { days, unit } = RANGES[range];
    const to = new Date();
    const from = new Date(to.getTime() - days * DAY_MS);
    const previousFrom = new Date(from.getTime() - days * DAY_MS);

    const [current, previous, series, ordersByStatus, fulfillment, top, ratings, coupons, catalog] = await Promise.all([
      this.kpis(from, to),
      this.kpis(previousFrom, from),
      this.salesSeries(from, to, unit),
      this.ordersByStatus(from, to),
      this.fulfillmentQueue(),
      this.topProducts(from, to),
      this.ratings(from, to),
      this.topCoupons(from, to),
      this.catalogCounts()
    ]);

    return {
      range,
      from,
      to,
      kpis: {
        revenue: { value: current.revenue, change: change(current.revenue, previous.revenue) },
        orders: { value: current.orders, change: change(current.orders, previous.orders) },
        paidOrders: { value: current.paidOrders, change: change(current.paidOrders, previous.paidOrders) },
        averageOrder: { value: current.averageOrder, change: change(current.averageOrder, previous.averageOrder) },
        newUsers: { value: current.newUsers, change: change(current.newUsers, previous.newUsers) },
        discounts: { value: current.discounts, change: change(current.discounts, previous.discounts) },
        estimatedProfit: { value: top.estimatedProfit, change: null }
      },
      sales: series,
      ordersByStatus,
      fulfillment,
      topVariants: top.variants,
      topCategories: top.categories,
      ratings,
      topCoupons: coupons,
      catalog
    };
  }

  async kpis(from, to) {
    const [orders, newUsers] = await Promise.all([
      Order.aggregate([
        { $match: { createdAt: { $gte: from, $lt: to } } },
        {
          $group: {
            _id: null,
            orders: { $sum: 1 },
            paidOrders: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, 1, 0] } },
            revenue: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, '$amount', 0] } },
            discounts: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, { $ifNull: ['$discount', 0] }, 0] } }
          }
        }
      ]),
      User.countDocuments({ createdAt: { $gte: from, $lt: to }, deletedAt: null })
    ]);

    const totals = orders[0] ?? { orders: 0, paidOrders: 0, revenue: 0, discounts: 0 };
    return {
      orders: totals.orders,
      paidOrders: totals.paidOrders,
      revenue: roundCurrency(totals.revenue),
      discounts: roundCurrency(totals.discounts),
      averageOrder: totals.paidOrders ? roundCurrency(totals.revenue / totals.paidOrders) : 0,
      newUsers
    };
  }

  async salesSeries(from, to, unit) {
    const format = unit === 'month' ? '%Y-%m' : '%Y-%m-%d';
    const rows = await Order.aggregate([
      { $match: { status: 'paid', createdAt: { $gte: from, $lt: to } } },
      {
        $group: {
          _id: { $dateToString: { format, date: '$createdAt', timezone: TIMEZONE } },
          revenue: { $sum: '$amount' },
          orders: { $sum: 1 }
        }
      }
    ]);

    const byKey = new Map(rows.map((row) => [row._id, row]));
    return {
      unit,
      points: bucketKeys(from, to, unit).map((key) => ({
        key,
        revenue: roundCurrency(byKey.get(key)?.revenue ?? 0),
        orders: byKey.get(key)?.orders ?? 0
      }))
    };
  }

  async ordersByStatus(from, to) {
    const rows = await Order.aggregate([
      { $match: { createdAt: { $gte: from, $lt: to } } },
      { $group: { _id: { status: '$status', fulfillment: '$fulfillmentStatus' }, count: { $sum: 1 } } }
    ]);

    const payment = { pending: 0, paid: 0, cancelled: 0 };
    const fulfillment = { unfulfilled: 0, printing: 0, shipped: 0, delivered: 0 };
    for (const row of rows) {
      payment[row._id.status] = (payment[row._id.status] ?? 0) + row.count;
      if (row._id.status === 'paid') {
        const key = row._id.fulfillment ?? 'unfulfilled';
        fulfillment[key] = (fulfillment[key] ?? 0) + row.count;
      }
    }

    return { payment, fulfillment };
  }

  /** Pedidos pagados que aún hay que imprimir o enviar (de cualquier fecha), los más antiguos primero. */
  async fulfillmentQueue() {
    const filter = { status: 'paid', fulfillmentStatus: { $in: ['unfulfilled', 'printing'] } };
    const [count, oldest] = await Promise.all([
      Order.countDocuments(filter),
      Order.find(filter)
        .sort({ createdAt: 1 })
        .limit(5)
        .select('code amount fulfillmentStatus createdAt userId')
        .populate({ path: 'userId', select: 'email username' })
        .lean()
    ]);

    return {
      count,
      oldest: oldest.map((order) => ({
        id: String(order._id),
        code: order.code,
        amount: order.amount,
        fulfillmentStatus: order.fulfillmentStatus ?? 'unfulfilled',
        createdAt: order.createdAt,
        user: order.userId ? { id: String(order.userId._id), email: order.userId.email, username: order.userId.username } : null
      }))
    };
  }

  /**
   * Variantes y categorías más vendidas y margen estimado (ventas - coste - descuentos).
   * El coste es el guardado al comprar o, en pedidos antiguos, el coste actual de la variante.
   */
  async topProducts(from, to) {
    const paidOrders = await Order.find({ status: 'paid', createdAt: { $gte: from, $lt: to } })
      .select('_id discount')
      .lean();
    const orderIds = paidOrders.map((order) => order._id);
    const discounts = paidOrders.reduce((sum, order) => sum + (order.discount ?? 0), 0);

    if (orderIds.length === 0) {
      return { variants: [], categories: [], estimatedProfit: 0 };
    }

    const lines = await OrderItem.aggregate([
      { $match: { orderId: { $in: orderIds } } },
      { $lookup: { from: 'print_variants', localField: 'variantId', foreignField: '_id', as: 'variant' } },
      { $unwind: { path: '$variant', preserveNullAndEmptyArrays: true } },
      { $lookup: { from: 'prints', localField: 'variant.printId', foreignField: '_id', as: 'print' } },
      { $unwind: { path: '$print', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          variantId: 1,
          quantity: 1,
          categoryId: '$print.categoryId',
          sku: { $ifNull: ['$sku', '$variant.sku'] },
          printName: { $ifNull: ['$printName', '$print.name'] },
          color: { $ifNull: ['$color', '$variant.color'] },
          revenue: { $multiply: ['$price', '$quantity'] },
          cost: { $multiply: [{ $ifNull: ['$costPrice', { $ifNull: ['$variant.costPrice', 0] }] }, '$quantity'] }
        }
      }
    ]);

    const variants = new Map();
    const categories = new Map();
    let revenue = 0;
    let cost = 0;

    for (const line of lines) {
      revenue += line.revenue;
      cost += line.cost;

      const variantKey = String(line.variantId);
      const variant = variants.get(variantKey) ?? {
        variantId: variantKey, sku: line.sku, printName: line.printName, color: line.color, units: 0, revenue: 0
      };
      variant.units += line.quantity;
      variant.revenue += line.revenue;
      variants.set(variantKey, variant);

      const categoryKey = line.categoryId ? String(line.categoryId) : 'none';
      const category = categories.get(categoryKey) ?? { categoryId: line.categoryId ? categoryKey : null, units: 0, revenue: 0 };
      category.units += line.quantity;
      category.revenue += line.revenue;
      categories.set(categoryKey, category);
    }

    const categoryNames = await Category.find({ _id: { $in: [...categories.values()].map((c) => c.categoryId).filter(Boolean) } })
      .select('name')
      .lean();
    const nameById = new Map(categoryNames.map((category) => [String(category._id), category.name]));

    const sortByRevenue = (a, b) => b.revenue - a.revenue || b.units - a.units;

    return {
      variants: [...variants.values()].sort(sortByRevenue).slice(0, 5)
        .map((variant) => ({ ...variant, revenue: roundCurrency(variant.revenue) })),
      categories: [...categories.values()].sort(sortByRevenue).slice(0, 5)
        .map((category) => ({
          ...category,
          name: category.categoryId ? nameById.get(category.categoryId) ?? 'Categoría eliminada' : 'Sin categoría',
          revenue: roundCurrency(category.revenue)
        })),
      estimatedProfit: roundCurrency(revenue - cost - discounts)
    };
  }

  async ratings(from, to) {
    const [overall, period, latest] = await Promise.all([
      VariantReview.aggregate([{ $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } }]),
      VariantReview.countDocuments({ createdAt: { $gte: from, $lt: to } }),
      VariantReview.find()
        .sort({ createdAt: -1 })
        .limit(5)
        .populate({ path: 'userId', select: 'username' })
        .populate({ path: 'variantId', select: 'printId color', populate: { path: 'printId', select: 'name' } })
        .lean()
    ]);

    return {
      average: overall[0] ? Math.round(overall[0].average * 10) / 10 : 0,
      total: overall[0]?.count ?? 0,
      inPeriod: period,
      latest: latest.map((review) => ({
        id: String(review._id),
        rating: review.rating,
        comment: review.comment,
        createdAt: review.createdAt,
        username: review.userId?.username ?? null,
        printName: review.variantId?.printId?.name ?? null,
        printId: review.variantId?.printId?._id ? String(review.variantId.printId._id) : null
      }))
    };
  }

  async topCoupons(from, to) {
    const rows = await CouponRedemption.aggregate([
      { $match: { status: 'active', createdAt: { $gte: from, $lt: to } } },
      { $group: { _id: '$couponId', uses: { $sum: 1 }, discount: { $sum: '$discount' } } },
      { $sort: { uses: -1, discount: -1 } },
      { $limit: 5 },
      { $lookup: { from: 'coupons', localField: '_id', foreignField: '_id', as: 'coupon' } },
      { $unwind: { path: '$coupon', preserveNullAndEmptyArrays: true } }
    ]);

    return rows.map((row) => ({
      couponId: String(row._id),
      code: row.coupon?.code ?? '—',
      uses: row.uses,
      discount: roundCurrency(row.discount)
    }));
  }

  /** Totales del catálogo (sustituye a descargar todos los listados en el navegador). */
  async catalogCounts() {
    const count = async (Model) => {
      const [total, active] = await Promise.all([
        Model.countDocuments({ deletedAt: null }),
        Model.countDocuments({ deletedAt: null, isActive: true })
      ]);
      return { total, active };
    };

    const [prints, categories, materials, variants, roles, users] = await Promise.all([
      count(Print), count(Category), count(Material), count(PrintVariant), count(Role), count(User)
    ]);

    return { prints, categories, materials, variants, roles, users };
  }
}

module.exports = new StatsService();
module.exports.RANGES = RANGES;
module.exports.bucketKeys = bucketKeys;
