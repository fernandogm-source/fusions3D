import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged, firstValueFrom, Subject } from 'rxjs';
import { CheckoutOrder } from '../../../../core/models/checkout.model';
import { User } from '../../../../core/models/user.model';
import { AdminOrdersService } from '../../../../core/services/admin-orders.service';
import { UsersService } from '../../../../core/services/users.service';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { Pagination } from '../../../../shared/components/pagination/pagination';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { formatPrecio } from '../../../../shared/utils/format.util';
import { orderStatusBadge, orderStatusLabel } from '../../../../shared/utils/order-status.util';

const ORDERS_LIMIT = 10;

/** Pedidos de un usuario con filtro por rango de fechas y búsqueda por código. */
@Component({
  selector: 'app-orders-user',
  imports: [DatePipe, RouterLink, EmptyState, ErrorState, PageHeader, Pagination],
  templateUrl: './orders-user.html',
})
export class OrdersUserPage {
  private readonly route = inject(ActivatedRoute);
  private readonly usersService = inject(UsersService);
  private readonly ordersService = inject(AdminOrdersService);
  private readonly code$ = new Subject<string>();

  protected readonly userId = this.route.snapshot.paramMap.get('userId') ?? '';
  protected readonly user = signal<User | null>(null);
  protected readonly orders = signal<CheckoutOrder[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(1);
  protected readonly code = signal('');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly loading = signal(false);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  private lastRequest = 0;
  protected readonly totalPages = computed(() => Math.ceil(this.total() / ORDERS_LIMIT));
  protected readonly hasFilters = computed(() => !!(this.code() || this.from() || this.to()));
  protected readonly invalidRange = computed(() => !!this.from() && !!this.to() && this.from() > this.to());
  protected readonly price = formatPrecio;
  protected readonly statusLabel = orderStatusLabel;
  protected readonly statusBadge = orderStatusBadge;

  constructor() {
    this.code$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((value) => this.applyFilter(() => this.code.set(value)));
    void this.loadUser();
    void this.loadOrders();
  }

  protected onCode(value: string): void {
    this.code$.next(value.trim());
  }

  protected onFrom(value: string): void {
    this.applyFilter(() => this.from.set(value));
  }

  protected onTo(value: string): void {
    this.applyFilter(() => this.to.set(value));
  }

  protected clearFilters(): void {
    this.applyFilter(() => {
      this.code.set('');
      this.from.set('');
      this.to.set('');
    });
  }

  protected onPage(page: number): void {
    this.page.set(page);
    void this.loadOrders();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected retry(): void {
    void this.loadOrders();
  }

  private applyFilter(change: () => void): void {
    change();
    this.page.set(1);
    void this.loadOrders();
  }

  private async loadUser(): Promise<void> {
    try {
      this.user.set(await firstValueFrom(this.usersService.getById(this.userId)));
    } catch (error) {
      this.error.set(getErrorMessage(error));
    }
  }

  private async loadOrders(): Promise<void> {
    if (this.invalidRange()) return;

    const request = ++this.lastRequest;
    this.loading.set(true);
    this.error.set(null);
    try {
      const data = await this.ordersService.listOrders(this.userId, {
        code: this.code() || undefined,
        from: this.from() ? startOfDay(this.from()) : undefined,
        to: this.to() ? startOfDay(this.to(), 1) : undefined,
        page: this.page(),
        limit: ORDERS_LIMIT,
      });
      if (request !== this.lastRequest) return;
      this.orders.set(data.orders);
      this.total.set(data.total);
      this.loaded.set(true);
    } catch (error) {
      if (request === this.lastRequest) this.error.set(getErrorMessage(error));
    } finally {
      if (request === this.lastRequest) this.loading.set(false);
    }
  }
}

/** Inicio del día local indicado (YYYY-MM-DD) desplazado `days` días, en ISO. */
function startOfDay(value: string, days = 0): string {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day + days).toISOString();
}
