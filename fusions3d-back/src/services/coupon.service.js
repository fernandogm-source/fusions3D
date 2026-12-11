const repository = require('../repositories/coupon.repository');
const { AppError } = require('../utils/app.error');
const { buildSort, buildViewFilter, searchRegex, toPage, toSkipLimit } = require('../utils/pagination.util');
const audit = require('./audit.service');
const { runBulk } = require('./bulk.service');

const ENTITY = 'Coupon';

/** Importe mínimo que Stripe permite cobrar en euros. */
const MIN_CHARGE_AMOUNT = 0.5;

const roundCurrency = (value) => Math.round(value * 100) / 100;

/** Descuento de un cupón sobre un subtotal. Nunca supera el subtotal. */
function calculateDiscount(coupon, subtotal) {
  let discount = coupon.type === 'percent'
    ? subtotal * (coupon.value / 100)
    : coupon.value;

  if (coupon.type === 'percent' && coupon.maxDiscount) {
    discount = Math.min(discount, coupon.maxDiscount);
  }

  return roundCurrency(Math.min(discount, subtotal));
}

/** Estado legible del cupón para el panel. */
function couponState(coupon, now = new Date()) {
  if (coupon.deletedAt) return 'deleted';
  if (!coupon.isActive) return 'inactive';
  if (coupon.expiresAt && coupon.expiresAt <= now) return 'expired';
  if (coupon.startsAt && coupon.startsAt > now) return 'scheduled';
  if (coupon.maxUses !== null && coupon.maxUses !== undefined && coupon.usesCount >= coupon.maxUses) return 'exhausted';
  return 'active';
}

class CouponService {
  async getPage({ search, view, page, limit, sort, dir, status }) {
    const now = new Date();
    const filter = buildViewFilter(view);
    if (search) filter.code = searchRegex(search);

    if (status === 'active') {
      Object.assign(filter, {
        isActive: true,
        $and: [
          { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
          { $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] }
        ]
      });
    } else if (status === 'inactive') {
      filter.isActive = false;
    } else if (status === 'expired') {
      filter.expiresAt = { $lte: now };
    } else if (status === 'scheduled') {
      filter.startsAt = { $gt: now };
    }

    const [items, total] = await Promise.all([
      repository.findPage(filter, { ...toSkipLimit(page, limit), sort: buildSort(sort, dir) }),
      repository.countPage(filter)
    ]);

    const stats = await repository.statsByCoupon(items.map((coupon) => coupon._id));
    const statsById = new Map(stats.map((entry) => [String(entry._id), entry]));

    return toPage(items.map((coupon) => this.toView(coupon, statsById.get(String(coupon._id)), now)), total, page, limit);
  }

  async getById(id) {
    const coupon = await repository.findById(id);
    if (!coupon) {
      throw new AppError('Cupón no encontrado', 404, 'COUPON_NOT_FOUND');
    }

    const [stats] = await repository.statsByCoupon([coupon._id]);
    return this.toView(coupon, stats);
  }

  async create(data) {
    if (await repository.existsByCode(data.code)) {
      throw new AppError('Ya existe un cupón con ese código', 409, 'COUPON_CODE_EXISTS');
    }

    const coupon = await repository.create(data);
    await audit.record({ action: 'create', entity: ENTITY, entityId: coupon._id, after: coupon, entityLabel: coupon.code });
    return this.toView(coupon);
  }

  async update(id, body) {
    const existing = await repository.findById(id);
    if (!existing) {
      throw new AppError('Cupón no encontrado', 404, 'COUPON_NOT_FOUND');
    }

    if (body.code && body.code !== existing.code && await repository.existsByCode(body.code, id)) {
      throw new AppError('Ya existe un cupón con ese código', 409, 'COUPON_CODE_EXISTS');
    }

    const merged = { ...existing, ...body };
    if (merged.type === 'percent' && merged.value > 100) {
      throw new AppError('Un porcentaje no puede superar el 100 %', 400, 'COUPON_INVALID');
    }
    if (merged.startsAt && merged.expiresAt && new Date(merged.startsAt) >= new Date(merged.expiresAt)) {
      throw new AppError('La fecha de inicio debe ser anterior a la de caducidad', 400, 'COUPON_INVALID');
    }
    if (merged.maxUses !== null && merged.maxUses !== undefined && merged.maxUses < existing.usesCount) {
      throw new AppError(`El cupón ya se ha usado ${existing.usesCount} veces`, 409, 'COUPON_INVALID');
    }

    const coupon = await repository.updateById(id, body);
    await audit.record({ action: 'update', entity: ENTITY, entityId: id, before: existing, after: coupon, entityLabel: coupon.code });
    return this.toView(coupon);
  }

  async setActive(id) {
    const coupon = await this.findWithDeletedOrFail(id);
    return this.applyActive(coupon, !coupon.isActive);
  }

  async setActiveTo(id, active) {
    const coupon = await this.findWithDeletedOrFail(id);
    if (coupon.isActive === active) return coupon;
    return this.applyActive(coupon, active);
  }

  async applyActive(coupon, newActive) {
    if (coupon.deletedAt) {
      throw new AppError('No se puede activar un cupón eliminado', 400, 'COUPON_DELETED');
    }

    const updated = await repository.setActiveById(coupon._id, newActive);
    await audit.record({
      action: newActive ? 'activate' : 'deactivate',
      entity: ENTITY,
      entityId: coupon._id,
      before: { isActive: coupon.isActive },
      after: { isActive: newActive },
      entityLabel: coupon.code
    });
    return this.toView(updated);
  }

  async softDelete(id) {
    const existing = await repository.findById(id);
    if (!existing) {
      throw new AppError('Cupón no encontrado', 404, 'COUPON_NOT_FOUND');
    }

    const coupon = await repository.softDelete(id);
    await audit.record({ action: 'soft_delete', entity: ENTITY, entityId: id, entityLabel: existing.code });
    return { message: 'Cupón eliminado correctamente', data: this.toView(coupon) };
  }

  async restore(id) {
    const coupon = await this.findWithDeletedOrFail(id);
    if (!coupon.deletedAt) {
      throw new AppError('El cupón no está eliminado', 400, 'NOT_DELETED');
    }

    if (await repository.existsByCode(coupon.code, id)) {
      throw new AppError('Ya existe otro cupón con ese código', 409, 'COUPON_CODE_EXISTS');
    }

    const restored = await repository.restoreById(id);
    await audit.record({ action: 'restore', entity: ENTITY, entityId: id, entityLabel: coupon.code });
    return { message: 'Cupón restaurado correctamente', data: this.toView(restored) };
  }

  async bulk(body, requesterId) {
    return runBulk(this, body, requesterId);
  }

  async findWithDeletedOrFail(id) {
    const coupon = await repository.findByIdWithDeleted(id);
    if (!coupon) {
      throw new AppError('Cupón no encontrado', 404, 'COUPON_NOT_FOUND');
    }
    return coupon;
  }

  /**
   * Comprueba que el cupón se puede aplicar a este usuario y subtotal, y devuelve el descuento.
   * Lanza un error con el motivo concreto si no se puede usar.
   */
  async evaluate(code, userId, subtotal, session = null) {
    const coupon = await repository.findByCode(code, session);
    const now = new Date();

    if (!coupon || !coupon.isActive) {
      throw new AppError('El cupón no existe o no está disponible', 404, 'COUPON_NOT_FOUND');
    }
    if (coupon.startsAt && coupon.startsAt > now) {
      throw new AppError('El cupón todavía no está activo', 422, 'COUPON_NOT_STARTED');
    }
    if (coupon.expiresAt && coupon.expiresAt <= now) {
      throw new AppError('El cupón ha caducado', 422, 'COUPON_EXPIRED');
    }
    if (coupon.maxUses !== null && coupon.maxUses !== undefined && coupon.usesCount >= coupon.maxUses) {
      throw new AppError('El cupón ya no tiene usos disponibles', 422, 'COUPON_EXHAUSTED');
    }
    if (subtotal < (coupon.minOrderAmount ?? 0)) {
      throw new AppError(
        `El cupón requiere un pedido mínimo de ${coupon.minOrderAmount.toFixed(2).replace('.', ',')} €`,
        422,
        'COUPON_MIN_AMOUNT'
      );
    }

    const used = await repository.countActiveRedemptions(coupon._id, userId, session);
    if (used >= (coupon.maxUsesPerUser ?? 1)) {
      throw new AppError('Ya has usado este cupón el máximo de veces permitido', 422, 'COUPON_USER_LIMIT');
    }

    const discount = calculateDiscount(coupon, subtotal);
    const total = roundCurrency(subtotal - discount);
    if (total < MIN_CHARGE_AMOUNT) {
      throw new AppError('El total con descuento debe ser de al menos 0,50 €', 422, 'AMOUNT_TOO_LOW');
    }

    return { coupon, discount, total };
  }

  /** Vista previa para el carrito: no reserva nada. */
  async preview(code, userId, subtotal) {
    const { coupon, discount, total } = await this.evaluate(code, userId, subtotal);
    return {
      code: coupon.code,
      description: coupon.description,
      type: coupon.type,
      value: coupon.value,
      subtotal,
      discount,
      total
    };
  }

  /**
   * Aplica el cupón dentro de la transacción del checkout: valida, suma el uso de forma atómica
   * y devuelve el descuento. Si otra compra agota el cupón a la vez, falla con COUPON_EXHAUSTED.
   */
  async reserve(code, userId, subtotal, session) {
    const result = await this.evaluate(code, userId, subtotal, session);
    const updated = await repository.incrementUses(result.coupon._id, session);
    if (!updated) {
      throw new AppError('El cupón ya no tiene usos disponibles', 422, 'COUPON_EXHAUSTED');
    }
    return result;
  }

  async recordRedemption({ couponId, userId, orderId, discount }, session) {
    await repository.createRedemption({ couponId, userId, orderId, discount }, session);
  }

  /** Libera el uso del cupón de un pedido cancelado. */
  async release(orderId, session) {
    const redemption = await repository.releaseRedemption(orderId, session);
    if (redemption) {
      await repository.decrementUses(redemption.couponId, session);
    }
  }

  toView(coupon, stats = null, now = new Date()) {
    if (!coupon) return coupon;
    return {
      ...coupon,
      state: couponState(coupon, now),
      redemptions: stats?.redemptions ?? 0,
      totalDiscount: roundCurrency(stats?.totalDiscount ?? 0)
    };
  }
}

module.exports = new CouponService();
module.exports.calculateDiscount = calculateDiscount;
module.exports.MIN_CHARGE_AMOUNT = MIN_CHARGE_AMOUNT;
