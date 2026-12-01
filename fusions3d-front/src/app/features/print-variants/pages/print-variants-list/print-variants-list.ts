import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, EMPTY, finalize, firstValueFrom, map, merge, Subject, switchMap, tap } from 'rxjs';
import { PrintVariant } from '../../../../core/models/print-variant.model';
import { ADMIN_PAGE_LIMIT } from '../../../../core/models/page.model';
import { PrintVariantsService } from '../../../../core/services/print-variants.service';
import { PrintVariantTable } from '../../components/print-variant-table/print-variant-table';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { Pagination } from '../../../../shared/components/pagination/pagination';
import { confirmAction, showError, showSuccess } from '../../../../shared/utils/alert.util';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { AdminListQuery, parseAdminListQuery, toAdminListParams } from '../../../../shared/utils/admin-list-query.util';

/**
 * Variantes en el panel. La URL (`search`, `page`, `trash`) es la fuente de verdad:
 * cada cambio lanza una sola petición, cancela la anterior y mantiene visibles los resultados previos.
 */
@Component({
  selector: 'app-print-variants-list',
  imports: [PrintVariantTable, EmptyState, ErrorState, PageHeader, Pagination],
  templateUrl: './print-variants-list.html',
})
export class PrintVariantsListPage {
  private readonly service = inject(PrintVariantsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly search$ = new Subject<string>();
  private readonly reload$ = new Subject<void>();

  private readonly params = toSignal(this.route.queryParams, { initialValue: this.route.snapshot.queryParams });
  protected readonly query = computed(() => parseAdminListQuery(this.params()));
  protected readonly trashView = computed(() => this.query().trash);
  protected readonly search = computed(() => this.query().search);
  protected readonly page = computed(() => this.query().page);

  protected readonly variants = signal<PrintVariant[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(false);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly totalPages = computed(() => Math.ceil(this.total() / ADMIN_PAGE_LIMIT));

  constructor() {
    this.search$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((term) => this.update({ search: term, page: 1 }, true));

    merge(toObservable(this.query), this.reload$.pipe(map(() => this.query())))
      .pipe(
        switchMap((query) => this.fetch(query)),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  protected onSearch(value: string): void {
    this.search$.next(value.trim());
  }

  protected showTrash(value: boolean): void {
    this.update({ trash: value, page: 1 });
  }

  protected onPage(page: number): void {
    this.update({ page });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected retry(): void {
    this.reload$.next();
  }

  protected create(): void { void this.router.navigate(['/admin/print-variants/nueva']); }

  protected async remove(variant: PrintVariant): Promise<void> {
    if (!(await confirmAction({ title: '¿Eliminar variante?', text: `La variante ${variant.sku} se moverá a la papelera.`, confirmText: 'Sí, eliminar' }))) return;
    try {
      await firstValueFrom(this.service.softDelete(variant._id));
      showSuccess('Variante eliminada.');
      this.reload$.next();
    } catch (error) {
      showError(getErrorMessage(error));
    }
  }

  protected async toggle(variant: PrintVariant): Promise<void> {
    try {
      await firstValueFrom(this.service.toggleActive(variant._id));
      showSuccess('Estado de la variante actualizado.');
      this.reload$.next();
    } catch (error) {
      showError(getErrorMessage(error));
    }
  }

  protected async restore(variant: PrintVariant): Promise<void> {
    try {
      await firstValueFrom(this.service.restore(variant._id));
      showSuccess('Variante restaurada.');
      this.reload$.next();
    } catch (error) {
      showError(getErrorMessage(error));
    }
  }

  private fetch(query: AdminListQuery) {
    this.loading.set(true);
    this.error.set(null);

    return this.service.getPage({
      search: query.search || undefined,
      view: query.trash ? 'trash' : 'catalog',
      page: query.page,
      limit: ADMIN_PAGE_LIMIT,
    }).pipe(
      tap((data) => {
        if (!data.items.length && query.page > 1) {
          this.update({ page: Math.max(1, Math.ceil(data.total / ADMIN_PAGE_LIMIT)) }, true);
          return;
        }
        this.variants.set(data.items);
        this.total.set(data.total);
        this.loaded.set(true);
      }),
      catchError((error) => {
        this.error.set(getErrorMessage(error));
        return EMPTY;
      }),
      finalize(() => this.loading.set(false)),
    );
  }

  private update(changes: Partial<AdminListQuery>, replaceUrl = false): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: toAdminListParams({ ...this.query(), ...changes }),
      replaceUrl,
    });
  }
}
