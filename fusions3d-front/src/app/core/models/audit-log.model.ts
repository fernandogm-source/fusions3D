export type AuditAction =
  | 'create'
  | 'update'
  | 'soft_delete'
  | 'restore'
  | 'activate'
  | 'deactivate'
  | 'role_change'
  | 'delete'
  | 'order_fulfillment'
  | 'order_cancel'
  | 'order_notes'
  | 'revoke_sessions';

export type AuditEntity = 'Print' | 'Category' | 'Material' | 'PrintVariant' | 'Role' | 'User' | 'Review' | 'Order' | 'Coupon';

/** Registro de un cambio hecho desde el panel (`/api/audit-logs`). */
export interface AuditLog {
  _id: string;
  actorId: string | null;
  actorEmail: string | null;
  action: AuditAction;
  entity: AuditEntity;
  entityId: string;
  entityLabel: string | null;
  changes: { before: Record<string, unknown> | null; after: Record<string, unknown> | null };
  bulk: boolean;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
}

export const AUDIT_ACTIONS: Record<AuditAction, { label: string; badge: string }> = {
  create: { label: 'Creación', badge: 'badge-success' },
  update: { label: 'Edición', badge: 'badge-brand' },
  soft_delete: { label: 'A la papelera', badge: 'badge-danger' },
  restore: { label: 'Restauración', badge: 'badge-success' },
  activate: { label: 'Activación', badge: 'badge-success' },
  deactivate: { label: 'Desactivación', badge: 'badge-warning' },
  role_change: { label: 'Cambio de rol', badge: 'badge-warning' },
  delete: { label: 'Borrado', badge: 'badge-danger' },
  order_fulfillment: { label: 'Envío', badge: 'badge-brand' },
  order_cancel: { label: 'Cancelación', badge: 'badge-danger' },
  order_notes: { label: 'Notas', badge: 'badge-muted' },
  revoke_sessions: { label: 'Cierre de sesiones', badge: 'badge-warning' },
};

export const AUDIT_ENTITIES: Record<AuditEntity, string> = {
  Print: 'Impresión',
  Category: 'Categoría',
  Material: 'Material',
  PrintVariant: 'Variante',
  Role: 'Rol',
  User: 'Usuario',
  Review: 'Comentario',
  Order: 'Pedido',
  Coupon: 'Cupón',
};
