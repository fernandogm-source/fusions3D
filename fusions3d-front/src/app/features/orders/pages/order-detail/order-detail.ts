import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AdminOrderDetail, CheckoutOrderItem } from '../../../../core/models/checkout.model';
import { AdminOrdersService } from '../../../../core/services/admin-orders.service';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { confirmAction, showError, showSuccess } from '../../../../shared/utils/alert.util';
import { readBlobError, saveBlob } from '../../../../shared/utils/download.util';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { formatPrecio } from '../../../../shared/utils/format.util';
import {
  FULFILLMENT_STATUS,
  FULFILLMENT_STEPS,
  fulfillmentBadge,
  fulfillmentLabel,
  historyLabel,
  orderStatusBadge,
  orderStatusLabel,
  ticketStatusLabel,
} from '../../../../shared/utils/order-status.util';
import { placeholderImage } from '../../../../shared/utils/placeholder-image.util';

/**
 * Detalle de un pedido en el panel: líneas, dirección, historial, factura y gestión.
 * - El envío avanza paso a paso (sin preparar → imprimiendo → enviado → entregado) solo si está pagado.
 * - Solo se pueden cancelar pedidos pendientes de pago (no hay reembolsos).
 */
@Component({
  selector: 'app-order-detail',
  imports: [DatePipe, RouterLink, PageHeader, ErrorState],
  templateUrl: './order-detail.html',
})
export class OrderDetailPage {
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(AdminOrdersService);

  protected readonly id = this.route.snapshot.paramMap.get('id') ?? '';
  protected readonly detail = signal<AdminOrderDetail | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly downloading = signal(false);

  protected readonly trackingNumber = signal('');
  protected readonly carrier = signal('');
  protected readonly note = signal('');
  protected readonly notes = signal('');

  protected readonly price = formatPrecio;
  protected readonly statusLabel = orderStatusLabel;
  protected readonly statusBadge = orderStatusBadge;
  protected readonly ticketLabel = ticketStatusLabel;
  protected readonly fulfillmentLabel = fulfillmentLabel;
  protected readonly fulfillmentBadge = fulfillmentBadge;
  protected readonly historyLabel = historyLabel;
  protected readonly steps = FULFILLMENT_STEPS;

  protected readonly order = computed(() => this.detail()?.order ?? null);
  protected readonly next = computed(() => this.detail()?.nextFulfillmentStatus ?? null);
  protected readonly nextAction = computed(() => (this.next() ? FULFILLMENT_STATUS[this.next()!].action : ''));
  protected readonly currentStep = computed(() => FULFILLMENT_STEPS.indexOf(this.order()?.fulfillmentStatus ?? 'unfulfilled'));
  protected readonly notesChanged = computed(() => this.notes() !== (this.order()?.adminNotes ?? ''));
  /** Historial con lo más reciente arriba. */
  protected readonly history = computed(() => [...(this.order()?.statusHistory ?? [])].reverse());

  constructor() {
    void this.load();
  }

  protected imageOf(item: CheckoutOrderItem): string {
    return item.cover?.imageUrl || placeholderImage(item.variantId, item.printName ?? undefined);
  }

  protected retry(): void {
    void this.load();
  }

  protected async advance(): Promise<void> {
    const next = this.next();
    if (!next || this.busy()) return;

    if (next === 'shipped' && !this.trackingNumber().trim()) {
      const confirmed = await confirmAction({
        title: '¿Enviar sin número de seguimiento?',
        text: 'El cliente no podrá seguir el paquete.',
        confirmText: 'Sí, marcar como enviado',
      });
      if (!confirmed) return;
    }

    await this.run(async () => {
      const updated = await this.service.advanceFulfillment(this.id, {
        status: next,
        ...(next === 'shipped' ? { trackingNumber: this.trackingNumber().trim(), carrier: this.carrier().trim() } : {}),
        ...(this.note().trim() ? { note: this.note().trim() } : {}),
      });
      this.apply(updated);
      this.note.set('');
      showSuccess(`Pedido marcado como "${fulfillmentLabel(next)}".`);
    });
  }

  protected async cancel(): Promise<void> {
    const order = this.order();
    if (!order || this.busy()) return;

    const confirmed = await confirmAction({
      title: `¿Cancelar el pedido ${order.code}?`,
      text: 'El cliente ya no podrá pagarlo. Si usó un cupón, el uso se libera.',
      confirmText: 'Sí, cancelar pedido',
    });
    if (!confirmed) return;

    await this.run(async () => {
      this.apply(await this.service.cancel(this.id, this.note().trim() || undefined));
      this.note.set('');
      showSuccess(`Pedido ${order.code} cancelado.`);
    });
  }

  protected async saveNotes(): Promise<void> {
    await this.run(async () => {
      this.apply(await this.service.updateNotes(this.id, this.notes().trim()));
      showSuccess('Notas guardadas.');
    });
  }

  protected async downloadInvoice(): Promise<void> {
    const detail = this.detail();
    if (!detail || this.downloading()) return;

    this.downloading.set(true);
    try {
      const blob = await this.service.downloadInvoice(this.id);
      saveBlob(blob, `factura-${detail.ticket?.number ?? detail.order.code}.pdf`);
    } catch (error) {
      showError(getErrorMessage(await readBlobError(error)));
    } finally {
      this.downloading.set(false);
    }
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await action();
    } catch {
      // El errorInterceptor ya muestra el aviso; se recarga por si el pedido cambió.
      void this.load();
    } finally {
      this.busy.set(false);
    }
  }

  private apply(detail: AdminOrderDetail): void {
    this.detail.set(detail);
    this.notes.set(detail.order.adminNotes ?? '');
    this.trackingNumber.set(detail.order.trackingNumber ?? '');
    this.carrier.set(detail.order.carrier ?? '');
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.apply(await this.service.getOrder(this.id));
    } catch (error) {
      this.error.set(getErrorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }
}
