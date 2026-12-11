export type CouponType = 'percent' | 'fixed';
export type CouponState = 'active' | 'inactive' | 'expired' | 'scheduled' | 'exhausted' | 'deleted';

/** Cupón de descuento tal y como lo devuelve `/api/coupons`. */
export interface Coupon {
  _id: string;
  code: string;
  description: string;
  type: CouponType;
  value: number;
  minOrderAmount: number;
  maxDiscount: number | null;
  startsAt: string | null;
  expiresAt: string | null;
  maxUses: number | null;
  usesCount: number;
  maxUsesPerUser: number;
  isActive: boolean;
  deletedAt: string | null;
  createdAt: string;
  /** Estado calculado en el servidor. */
  state: CouponState;
  /** Pedidos que lo usan (sin contar los cancelados). */
  redemptions: number;
  totalDiscount: number;
}

export interface CouponPayload {
  code: string;
  description?: string;
  type: CouponType;
  value: number;
  minOrderAmount?: number;
  maxDiscount?: number | null;
  startsAt?: string | null;
  expiresAt?: string | null;
  maxUses?: number | null;
  maxUsesPerUser?: number;
  isActive?: boolean;
}

/** Vista previa del cupón sobre el carrito (`/api/checkout/coupon/preview`). */
export interface CouponPreview {
  code: string;
  description: string;
  type: CouponType;
  value: number;
  subtotal: number;
  discount: number;
  total: number;
}

export const COUPON_STATE: Record<CouponState, { label: string; badge: string }> = {
  active: { label: 'Activo', badge: 'badge-success' },
  inactive: { label: 'Desactivado', badge: 'badge-muted' },
  expired: { label: 'Caducado', badge: 'badge-danger' },
  scheduled: { label: 'Programado', badge: 'badge-warning' },
  exhausted: { label: 'Agotado', badge: 'badge-danger' },
  deleted: { label: 'Eliminado', badge: 'badge-muted' },
};
