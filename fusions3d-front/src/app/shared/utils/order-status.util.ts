import { OrderStatus, TicketStatus } from '../../core/models/checkout.model';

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
