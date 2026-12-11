import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { catchError, EMPTY, finalize, from, map, merge, Subject, switchMap, tap } from 'rxjs';
import { CheckoutOrder } from '../../../../core/models/checkout.model';
import { SortDir } from '../../../../core/models/page.model';
import { User } from '../../../../core/models/user.model';
import { AdminOrdersService } from '../../../../core/services/admin-orders.service';
import { UsersService } from '../../../../core/services/users.service';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { Pagination } from '../../../../shared/components/pagination/pagination';
import { SearchInput } from '../../../../shared/components/search-input/search-input';
import { TableSkeleton } from '../../../../shared/components/skeleton/table-skeleton/table-skeleton';
import { SortHeader } from '../../../../shared/components/sort-header/sort-header';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { formatPrecio } from '../../../../shared/utils/format.util';
import { FULFILLMENT_STATUS, fulfillmentBadge, fulfillmentLabel, orderStatusBadge, orderStatusLabel } from '../../../../shared/utils/order-status.util';

const LIMIT = 15;
const KEYS = ['search', 'status', 'fulfillmentStatus', 'from', 'to', 'minAmount', 'maxAmount', 'userId', 'sort', 'dir', 'page'] as const;
type OrdersQuery = Record<(typeof KEYS)[number], string>;

/** Inicio del día local indicado (YYYY-MM-DD) desplazado `days` días, en ISO. */
function startOfDay(value: string, days = 0): string {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day + days).toISOString();
}

/** Pedidos de todos los clientes, con filtros por pago, envío, fechas, importe y cliente guardados en la URL. */
@Component({
  selector: 'app-orders-list',
  imports: [DatePipe, RouterLink, PageHeader, SearchInput, Pagination, EmptyState, ErrorState, TableSkeleton, SortHeader],
  templateUrl: './orders-list.html',
})
export class OrdersListPage {
  private readonly service = inject(AdminOrdersService);
  private readonly usersService = inject(UsersService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly reload$ = new Subject<void>();

  private readonly params = toSignal(this.route.queryParams, { initialValue: this.route.snapshot.queryParams });
  protected readonly query = computed<OrdersQuery>(() => {
    const params = this.params();
    return Object.fromEntries(KEYS.map((key) => [key, typeof params[key] === 'string' ? params[key] : ''])) as OrdersQuery;
  });
  protected readonly page = computed(() => Math.max(1, Number(this.query().page) || 1));
  protected readonly sort = computed(() => this.query().sort || 'createdAt');
  protected readonly dir = computed<SortDir>(() => (this.query().dir === 'asc' ? 'asc' : 'desc'));
  protected readonly hasFilters = computed(() => KEYS.some((key) => !['sort', 'dir', 'page'].includes(key) && this.query()[key]));
  protected readonly invalidRange = computed(() => !!this.query().from && !!this.query().to && this.query().from > this.query().to);

  protected readonly orders = signal<CheckoutOrder[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(false);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly filterUser = signal<User | null>(null);
  protected readonly totalPages = computed(() => Math.ceil(this.total() / LIMIT));

  protected readonly price = formatPrecio;
  protected readonly statusLabel = orderStatusLabel;
  protected readonly statusBadge = orderStatusBadge;
  protected readonly fulfillmentLabel = fulfillmentLabel;
  protected readonly fulfillmentBadge = fulfillmentBadge;
  protected readonly fulfillmentOptions = Object.entries(FULFILLMENT_STATUS).map(([value, meta]) => ({ value, label: meta.label }));

  constructor() {
    merge(toObservable(this.query), this.reload$.pipe(map(() => this.query())))
      .pipe(
        switchMap((query) => {
          if (this.invalidRange()) return EMPTY;
          this.loading.set(true);
          this.error.set(null);
          return from(this.service.list({
            search: query.search || undefined,
            status: query.status || undefined,
            fulfillmentStatus: query.fulfillmentStatus || undefined,
            from: query.from ? startOfDay(query.from) : undefined,
            to: query.to ? startOfDay(query.to, 1) : undefined,
            minAmount: query.minAmount || undefined,
            maxAmount: query.maxAmount || undefined,
            userId: query.userId || undefined,
            sort: this.sort(),
            dir: this.dir(),
            page: this.page(),
            limit: LIMIT,
          })).pipe(
            tap((data) => {
              this.orders.set(data.orders);
              this.total.set(data.total);
              this.loaded.set(true);
            }),
            catchError((error) => {
              this.error.set(getErrorMessage(error));
              return EMPTY;
            }),
            finalize(() => this.loading.set(false)),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();

    // Nombre del cliente cuando se filtra por un usuario concreto (desde su ficha).
    toObservable(computed(() => this.query().userId))
      .pipe(
        switchMap((userId) => (userId ? this.usersService.getById(userId).pipe(catchError(() => EMPTY)) : from([null]))),
        takeUntilDestroyed(),
      )
      .subscribe((user) => this.filterUser.set(user));
  }

  protected setFilter(key: keyof OrdersQuery, value: string): void {
    this.navigate({ [key]: value || null, page: null });
  }

  /** Atajo: pedidos pagados que aún hay que imprimir o enviar. */
  protected showToPrepare(): void {
    this.navigate({ status: 'paid', fulfillmentStatus: 'unfulfilled', page: null });
  }

  protected clearFilters(): void {
    this.navigate(Object.fromEntries(KEYS.filter((key) => !['sort', 'dir'].includes(key)).map((key) => [key, null])));
  }

  protected onSort(field: string): void {
    const dir: SortDir = this.sort() === field && this.dir() === 'desc' ? 'asc' : 'desc';
    const isDefault = field === 'createdAt' && dir === 'desc';
    this.navigate({ sort: isDefault ? null : field, dir: isDefault ? null : dir, page: null });
  }

  protected onPage(page: number): void {
    this.navigate({ page: page > 1 ? page : null });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected retry(): void {
    this.reload$.next();
  }

  private navigate(changes: Params): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: changes, queryParamsHandling: 'merge' });
  }
}
