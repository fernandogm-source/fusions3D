import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CheckoutOrderDetail, CheckoutOrderItem } from '../../../../core/models/checkout.model';
import { AdminOrdersService } from '../../../../core/services/admin-orders.service';
import { CheckoutService } from '../../../../core/services/checkout.service';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { formatPrecio } from '../../../../shared/utils/format.util';
import { placeholderImage } from '../../../../shared/utils/placeholder-image.util';

/**
 * Resumen de un pedido de "Mis facturas". Solo accesible para el dueño del pedido.
 * En el panel (`data.admin`) muestra el mismo resumen para cualquier pedido, volviendo a los pedidos del usuario.
 */
@Component({
  selector: 'app-profile-invoice-detail',
  imports: [DatePipe, RouterLink, PageHeader, ErrorState],
  templateUrl: './profile-invoice-detail.html',
})
export class ProfileInvoiceDetailPage {
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(CheckoutService);
  private readonly adminService = inject(AdminOrdersService);

  protected readonly admin = this.route.snapshot.data['admin'] === true;
  protected readonly backLink = this.admin
    ? ['/admin/orders/users', this.route.snapshot.paramMap.get('userId') ?? '']
    : '/perfil/facturas';
  protected readonly backLabel = this.admin ? '← Volver a los pedidos del usuario' : '← Volver a mis facturas';
  protected readonly invoice = signal<CheckoutOrderDetail | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly price = formatPrecio;

  constructor() {
    void this.load();
  }

  protected imageOf(item: CheckoutOrderItem): string {
    return item.cover?.imageUrl || placeholderImage(item.variantId, item.printName ?? undefined);
  }

  protected retry(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;

    this.loading.set(true);
    this.error.set(null);
    try {
      this.invoice.set(this.admin ? await this.adminService.getOrder(id) : await this.service.getOrder(id));
    } catch (error) {
      this.error.set(getErrorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }
}
