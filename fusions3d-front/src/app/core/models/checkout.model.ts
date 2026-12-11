export type OrderStatus = 'pending' | 'paid' | 'cancelled';
export type PaymentStatus = 'pending' | 'paid' | 'cancelled';
export type TicketStatus = 'pending' | 'issued' | 'cancelled';

/** Pedido tal y como lo devuelve `/api/checkout`. */
export interface CheckoutOrder {
  id: string;
  code: string;
  amount: number;
  status: OrderStatus;
  createdAt: string;
}

export interface CheckoutOrdersResponse {
  orders: CheckoutOrder[];
  total: number;
  page: number;
  limit: number;
}

export interface CheckoutOrderItem {
  variantId: string;
  printName: string | null;
  color: string | null;
  cover: { imageUrl: string; altText: string | null } | null;
  price: number;
  quantity: number;
  totalPrice: number;
}

export interface CheckoutOrderDetail {
  order: CheckoutOrder;
  items: CheckoutOrderItem[];
  payment: { id: string; amount: number; status: PaymentStatus } | null;
  ticket: { id: string; amount: number; status: TicketStatus } | null;
}

export interface CheckoutResult {
  order: CheckoutOrder;
}

/** Respuesta de `/api/payments/:id/intent`. `clientSecret` es null si el pago ya está completado en Stripe. */
export interface PaymentIntentResult {
  paymentIntentId: string;
  status: string;
  clientSecret: string | null;
}

/** Filtros del listado de pedidos de un usuario en el panel (`/api/orders`). */
export interface AdminOrdersQuery {
  code?: string;
  /** Inicio del primer día incluido, en ISO. */
  from?: string;
  /** Inicio del día siguiente al último incluido, en ISO (exclusivo). */
  to?: string;
  page: number;
  limit: number;
}
