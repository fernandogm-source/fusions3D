import { FulfillmentStatus, OrderHistoryEntry, OrderStatus, TicketStatus } from '../../core/models/checkout.model';

const ORDER_STATUS: Record<OrderStatus, { label: string; badge: string }> = {
  pending: { label: 'Pendiente', badge: 'badge-warning' },
  paid: { label: 'Pagado', badge: 'badge-success' },
  cancelled: { label: 'Cancelado', badge: 'badge-danger' },
};

const TICKET_STATUS: Record<TicketStatus, string> = {
  pending: 'Pendiente',
  issued: 'Emitida',
  cancelled: 'Anulada',
};

export const FULFILLMENT_STATUS: Record<FulfillmentStatus, { label: string; badge: string; action: string }> = {
  unfulfilled: { label: 'Sin preparar', badge: 'badge-muted', action: '' },
  printing: { label: 'Imprimiendo', badge: 'badge-warning', action: 'Empezar a imprimir' },
  shipped: { label: 'Enviado', badge: 'badge-brand', action: 'Marcar como enviado' },
  delivered: { label: 'Entregado', badge: 'badge-success', action: 'Marcar como entregado' },
};

/** Orden de los pasos de envío, para dibujar el progreso. */
export const FULFILLMENT_STEPS: FulfillmentStatus[] = ['unfulfilled', 'printing', 'shipped', 'delivered'];

export function orderStatusLabel(status: OrderStatus): string {
  return ORDER_STATUS[status]?.label ?? status;
}

/** Clase de color del badge según el estado del pedido. */
export function orderStatusBadge(status: OrderStatus): string {
  return ORDER_STATUS[status]?.badge ?? 'badge-muted';
}

export function ticketStatusLabel(status: TicketStatus | undefined): string {
  return status ? TICKET_STATUS[status] ?? status : 'Pendiente';
}

export function fulfillmentLabel(status: FulfillmentStatus | undefined): string {
  return FULFILLMENT_STATUS[status ?? 'unfulfilled']?.label ?? status ?? '';
}

export function fulfillmentBadge(status: FulfillmentStatus | undefined): string {
  return FULFILLMENT_STATUS[status ?? 'unfulfilled']?.badge ?? 'badge-muted';
}

/** Texto de una entrada del historial del pedido. */
export function historyLabel(entry: OrderHistoryEntry): string {
  if (entry.type === 'payment') {
    return { pending: 'Pedido creado', paid: 'Pago recibido', cancelled: 'Pedido cancelado' }[entry.status] ?? entry.status;
  }
  return fulfillmentLabel(entry.status as FulfillmentStatus);
}
