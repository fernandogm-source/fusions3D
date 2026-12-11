import { CheckoutOrder } from './checkout.model';

/**
 * Cuenta de usuario tal y como la devuelve `/api/users`.
 * El nombre, teléfono y direcciones pertenecen al perfil y no se incluyen aquí.
 */
export interface User {
  _id: string;
  email: string;
  username: string;
  /** Id del rol asignado. */
  role: string;
  /** Nombre del rol (solo en el listado paginado). */
  roleName?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string | null;
  deletedAt: string | null;
}

export interface UserPayload {
  email: string;
  username: string;
  password?: string;
  role?: string;
}

export type UserUpdatePayload = Partial<UserPayload>;

/** Ficha completa de un usuario para el panel (`/api/users/:id/overview`). */
export interface UserOverview {
  user: User & { roleName: string | null; sessionsRevokedAt: string | null };
  profile: {
    name: string;
    phone: string | null;
    avatarUrl: string | null;
    addresses: { _id: string; street: string; city: string; state?: string; postalCode: string; country: string; isDefault: boolean }[];
  } | null;
  orders: {
    total: number;
    paid: number;
    pending: number;
    cancelled: number;
    totalSpent: number;
    averageOrder: number;
    lastOrderAt: string | null;
    recent: CheckoutOrder[];
  };
  reviews: {
    count: number;
    average: number;
    recent: { id: string; rating: number; comment: string; createdAt: string; printName: string | null; printId: string | null; color: string | null }[];
  };
  likesCount: number;
  coupons: { code: string | null; discount: number; orderId: string; usedAt: string }[];
  sessions: { active: number; items: { issuedAt: string; expiresAt: string }[] };
}
