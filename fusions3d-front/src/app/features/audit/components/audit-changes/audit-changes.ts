import { Component, computed, input } from '@angular/core';
import { AuditLog } from '../../../../core/models/audit-log.model';

interface ChangeRow {
  field: string;
  before: string;
  after: string;
}

const FIELD_LABELS: Record<string, string> = {
  name: 'Nombre',
  slug: 'Slug',
  status: 'Estado',
  isActive: 'Activo',
  description: 'Descripción',
  categoryId: 'Categoría',
  images: 'Imágenes',
  email: 'Email',
  username: 'Usuario',
  role: 'Rol',
  passwordUpdated: 'Contraseña cambiada',
  salePrice: 'Precio de venta',
  costPrice: 'Coste',
  printTime: 'Tiempo de impresión',
  color: 'Color',
  colorHex: 'Color (hex)',
  sku: 'SKU',
  materialId: 'Material',
  printId: 'Impresión',
  fulfillmentStatus: 'Envío',
  trackingNumber: 'Nº de seguimiento',
  carrier: 'Transportista',
  adminNotes: 'Notas internas',
  note: 'Nota',
  code: 'Código',
  type: 'Tipo',
  value: 'Valor',
  maxUses: 'Usos máximos',
  maxUsesPerUser: 'Usos por cliente',
  minOrderAmount: 'Pedido mínimo',
  maxDiscount: 'Descuento máximo',
  startsAt: 'Inicio',
  expiresAt: 'Caducidad',
  sessionsRevokedAt: 'Sesiones cerradas',
  rating: 'Valoración',
  comment: 'Comentario',
};

function format(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    return new Date(value).toLocaleString('es-ES');
  }
  if (Array.isArray(value)) {
    return value.map((item) => (typeof item === 'object' && item && 'imageUrl' in item ? String(item.imageUrl) : format(item))).join(', ') || '—';
  }
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/** Tabla "campo · antes → después" de un registro de auditoría. */
@Component({
  selector: 'app-audit-changes',
  template: `
    @if (rows().length) {
      <table class="w-full border-collapse text-left text-sm">
        <thead>
          <tr class="table-head">
            <th scope="col" class="py-2 pr-4">Campo</th>
            <th scope="col" class="py-2 pr-4">Antes</th>
            <th scope="col" class="py-2">Después</th>
          </tr>
        </thead>
        <tbody>
          @for (row of rows(); track row.field) {
            <tr class="border-b border-line last:border-0 align-top">
              <th scope="row" class="py-2 pr-4 font-medium text-ink-muted">{{ row.field }}</th>
              <td class="break-all py-2 pr-4 text-danger/90">{{ row.before }}</td>
              <td class="break-all py-2 text-success">{{ row.after }}</td>
            </tr>
          }
        </tbody>
      </table>
    } @else {
      <p class="text-sm text-ink-muted">Sin detalles de campos para esta acción.</p>
    }
  `,
})
export class AuditChanges {
  readonly log = input.required<AuditLog>();

  protected readonly rows = computed<ChangeRow[]>(() => {
    const { before, after } = this.log().changes ?? { before: null, after: null };
    const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])];
    return keys.map((key) => ({
      field: FIELD_LABELS[key] ?? key,
      before: format(before?.[key]),
      after: format(after?.[key]),
    }));
  });
}
