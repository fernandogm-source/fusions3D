export type OrderStatus = 'pending' | 'paid' | 'cancelled';
export type PaymentStatus = 'pending' | 'paid' | 'cancelled';
export type TicketStatus = 'pending' | 'issued' | 'cancelled';
/** Preparación y envío de un pedido pagado, en orden. */
export type FulfillmentStatus = 'unfulfilled' | 'printing' | 'shipped' | 'delivered';

export interface ShippingAddress {
  name: string;
  phone: string | null;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface OrderHistoryEntry {
  type: 'payment' | 'fulfillment';
  status: string;
  at: string;
  note: string | null;
  /** Solo en el panel: id del admin que hizo el cambio. */
  by?: string | null;
}

/** Pedido tal y como lo devuelve `/api/checkout` (y `/api/orders` en el panel). */
export interface CheckoutOrder {
  id: string;
  code: string;
  subtotal: number;
  discount: number;
  couponCode: string | null;
  amount: number;
  status: OrderStatus;
  fulfillmentStatus: FulfillmentStatus;
  trackingNumber: string | null;
  carrier: string | null;
  createdAt: string;
  /** Solo en el listado del panel. */
  user?: { id: string; email: string; username: string };
}

export interface CheckoutOrdersResponse {
  orders: CheckoutOrder[];
  total: number;
  page: number;
  limit: number;
  totalPages?: number;
}

export interface CheckoutOrderItem {
  variantId: string;
  sku: string | null;
  printName: string | null;
  materialName: string | null;
  color: string | null;
  cover: { imageUrl: string; altText: string | null } | null;
  price: number;
  quantity: number;
  totalPrice: number;
}

export interface CheckoutOrderDetail {
  order: CheckoutOrder & {
    shippingAddress: ShippingAddress | null;
    statusHistory: OrderHistoryEntry[];
    /** Solo en el panel. */
    adminNotes?: string;
  };
  items: CheckoutOrderItem[];
  payment: { id: string; amount: number; status: PaymentStatus } | null;
  ticket: { id: string; amount: number; status: TicketStatus; number: string | null; issuedAt: string | null } | null;
}

/** Detalle de un pedido en el panel: añade el cliente y el siguiente paso de envío permitido. */
export interface AdminOrderDetail extends CheckoutOrderDetail {
  user: { id: string; email: string; username: string } | null;
  nextFulfillmentStatus: FulfillmentStatus | null;
}

export interface CheckoutResult {
  order: CheckoutOrder;
}

/** Datos opcionales del checkout: cupón (uno por pedido) y dirección del perfil. */
export interface CheckoutRequest {
  couponCode?: string;
  addressId?: string;
}

/** Respuesta de `/api/payments/:id/intent`. `clientSecret` es null si el pago ya está completado en Stripe. */
export interface PaymentIntentResult {
  paymentIntentId: string;
  status: string;
  clientSecret: string | null;
}

/** Filtros del listado de pedidos del panel (`/api/orders`). */
export interface AdminOrdersQuery {
  userId?: string;
  search?: string;
  status?: string;
  fulfillmentStatus?: string;
  /** Inicio del primer día incluido, en ISO. */
  from?: string;
  /** Inicio del día siguiente al último incluido, en ISO (exclusivo). */
  to?: string;
  minAmount?: string;
  maxAmount?: string;
  sort?: string;
  dir?: 'asc' | 'desc';
  page: number;
  limit: number;
}
