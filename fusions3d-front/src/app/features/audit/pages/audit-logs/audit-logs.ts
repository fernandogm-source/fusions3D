import { DatePipe } from '@angular/common';
import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { catchError, EMPTY, finalize, map, merge, Subject, switchMap, tap } from 'rxjs';
import { AUDIT_ACTIONS, AUDIT_ENTITIES, AuditEntity, AuditLog } from '../../../../core/models/audit-log.model';
import { AuditLogsService } from '../../../../core/services/audit-logs.service';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { Pagination } from '../../../../shared/components/pagination/pagination';
import { SearchInput } from '../../../../shared/components/search-input/search-input';
import { TableSkeleton } from '../../../../shared/components/skeleton/table-skeleton/table-skeleton';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { AuditChanges } from '../../components/audit-changes/audit-changes';

const LIMIT = 20;
const FILTER_KEYS = ['search', 'entity', 'action', 'from', 'to', 'page'] as const;
type AuditQuery = Record<(typeof FILTER_KEYS)[number], string>;

/** Ruta del panel donde está la entidad de un registro, si existe. */
function entityLink(log: AuditLog): unknown[] | null {
  switch (log.entity) {
    case 'User': return ['/admin/users', log.entityId];
    case 'Order': return ['/admin/orders', log.entityId];
    case 'Coupon': return ['/admin/coupons', log.entityId, 'editar'];
    case 'Category': return ['/admin/categories', log.entityId, 'editar'];
    case 'Material': return ['/admin/materials', log.entityId, 'editar'];
    case 'Role': return ['/admin/roles', log.entityId, 'editar'];
    case 'PrintVariant': return ['/admin/print-variants', log.entityId, 'editar'];
    case 'Print': return ['/impresiones', log.entityId, 'editar'];
    default: return null;
  }
}

/** Registro de auditoría: quién cambió qué y cuándo, con filtros guardados en la URL. */
@Component({
  selector: 'app-audit-logs',
  imports: [DatePipe, RouterLink, PageHeader, SearchInput, Pagination, EmptyState, ErrorState, TableSkeleton, AuditChanges],
  templateUrl: './audit-logs.html',
})
export class AuditLogsPage {
  private readonly service = inject(AuditLogsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('detailDialog');
  private readonly reload$ = new Subject<void>();

  private readonly params = toSignal(this.route.queryParams, { initialValue: this.route.snapshot.queryParams });
  protected readonly query = computed<AuditQuery>(() => {
    const params = this.params();
    return Object.fromEntries(FILTER_KEYS.map((key) => [key, typeof params[key] === 'string' ? params[key] : ''])) as AuditQuery;
  });
  protected readonly page = computed(() => Math.max(1, Number(this.query().page) || 1));
  protected readonly hasFilters = computed(() => FILTER_KEYS.some((key) => key !== 'page' && this.query()[key]));

  protected readonly logs = signal<AuditLog[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(false);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly selected = signal<AuditLog | null>(null);
  protected readonly totalPages = computed(() => Math.ceil(this.total() / LIMIT));

  protected readonly actions = AUDIT_ACTIONS;
  protected readonly entities = AUDIT_ENTITIES;
  protected readonly actionOptions = Object.entries(AUDIT_ACTIONS).map(([value, meta]) => ({ value, label: meta.label }));
  protected readonly entityOptions = Object.entries(AUDIT_ENTITIES).map(([value, label]) => ({ value: value as AuditEntity, label }));
  protected readonly linkOf = entityLink;

  constructor() {
    merge(toObservable(this.query), this.reload$.pipe(map(() => this.query())))
      .pipe(
        switchMap((query) => {
          this.loading.set(true);
          this.error.set(null);
          return this.service.getPage({
            page: this.page(),
            limit: LIMIT,
            search: query.search || undefined,
            entity: query.entity || undefined,
            action: query.action || undefined,
            from: query.from ? new Date(`${query.from}T00:00:00`).toISOString() : undefined,
            to: query.to ? new Date(new Date(`${query.to}T00:00:00`).getTime() + 86_400_000).toISOString() : undefined,
          }).pipe(
            tap((data) => {
              this.logs.set(data.items);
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
  }

  protected setFilter(key: keyof AuditQuery, value: string): void {
    this.navigate({ [key]: value || null, page: null });
  }

  protected clearFilters(): void {
    this.navigate(Object.fromEntries(FILTER_KEYS.map((key) => [key, null])));
  }

  protected onPage(page: number): void {
    this.navigate({ page: page > 1 ? page : null });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected retry(): void {
    this.reload$.next();
  }

  protected open(log: AuditLog): void {
    this.selected.set(log);
    queueMicrotask(() => this.dialog()?.nativeElement.showModal());
  }

  protected close(): void {
    this.dialog()?.nativeElement.close();
  }

  private navigate(changes: Params): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: changes, queryParamsHandling: 'merge' });
  }
}
