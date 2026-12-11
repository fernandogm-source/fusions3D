import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { CheckoutOrder } from '../../../../core/models/checkout.model';
import { CheckoutService } from '../../../../core/services/checkout.service';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { Pagination } from '../../../../shared/components/pagination/pagination';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { formatPrecio } from '../../../../shared/utils/format.util';
import { orderStatusBadge, orderStatusLabel } from '../../../../shared/utils/order-status.util';

export const INVOICES_LIMIT = 10;

/** "Mis facturas": la página vive en la URL (`?page=`). Cada fila enlaza al detalle del pedido. */
@Component({
  selector: 'app-profile-invoices',
  imports: [DatePipe, RouterLink, RouterLinkActive, PageHeader, Pagination, ErrorState, EmptyState],
  templateUrl: './profile-invoices.html',
})
export class ProfileInvoicesPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(CheckoutService);

  private readonly params = toSignal(this.route.queryParams, { initialValue: this.route.snapshot.queryParams });
  protected readonly page = computed(() => readPage(this.params()['page']));
  protected readonly orders = signal<CheckoutOrder[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly totalPages = computed(() => Math.ceil(this.total() / INVOICES_LIMIT));
  protected readonly price = formatPrecio;
  protected readonly statusLabel = orderStatusLabel;
  protected readonly statusBadge = orderStatusBadge;

  constructor() {
    effect(() => {
      const page = this.page();
      untracked(() => void this.loadPage(page));
    });
  }

  protected onPage(page: number): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page: page > 1 ? page : null },
      queryParamsHandling: 'merge',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected retry(): void {
    void this.loadPage(this.page());
  }

  private async loadPage(page: number): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const data = await this.service.listOrders(page, INVOICES_LIMIT);
      this.orders.set(data.orders);
      this.total.set(data.total);

      const last = Math.max(this.totalPages(), 1);
      if (page > last) {
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { page: last > 1 ? last : null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      }
    } catch (error) {
      this.error.set(getErrorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }
}

function readPage(value: unknown): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const page = Number(raw);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}
