import { computed, Directive, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, EMPTY, finalize, firstValueFrom, map, merge, Observable, Subject, switchMap, tap } from 'rxjs';
import { ADMIN_PAGE_LIMIT, AdminPageQuery, BulkAction, BulkResult, Page, SortDir } from '../../../core/models/page.model';
import { confirmAction, showBulkResult, showError } from '../../utils/alert.util';
import { getErrorMessage } from '../../utils/error-message.util';
import { AdminListQuery, parseAdminListQuery, toAdminListParams } from '../../utils/admin-list-query.util';

const BULK_CONFIRM: Record<BulkAction, { title: string; confirmText: string } | null> = {
  activate: null,
  deactivate: { title: 'Desactivar seleccionados', confirmText: 'Sí, desactivar' },
  'soft-delete': { title: 'Eliminar seleccionados', confirmText: 'Sí, eliminar' },
  restore: null,
};

/**
 * Base de los listados paginados del panel.
 *
 * - La URL es la fuente de verdad (búsqueda, página, papelera, orden y filtros): cada cambio lanza
 *   una sola petición, cancela la anterior y mantiene visibles los resultados previos.
 * - Gestiona la selección de filas de la página actual y las acciones en bloque.
 *
 * Cada listado indica cómo pedir una página (`fetchPage`) y cómo ejecutar una acción en bloque (`bulkRequest`).
 */
@Directive()
export abstract class AdminPagedList<T extends { _id: string }> {
  protected readonly route = inject(ActivatedRoute);
  protected readonly router = inject(Router);
  protected readonly limit = ADMIN_PAGE_LIMIT;

  /** Campo de orden por defecto (debe estar permitido por la API). */
  protected abstract readonly defaultSort: string;
  protected readonly defaultDir: SortDir = 'asc';
  /** Filtros propios del listado que se guardan en la URL. */
  protected readonly filterKeys: readonly string[] = [];
  /** Nombre en plural para los mensajes (p. ej. "categorías"). */
  protected abstract readonly entityPlural: string;

  protected abstract fetchPage(query: AdminPageQuery): Observable<Page<T>>;
  protected abstract bulkRequest(ids: string[], action: BulkAction): Observable<BulkResult>;
  /** Texto con el que se identifica un elemento en los errores de una acción en bloque. */
  protected abstract labelOf(item: T): string;
  /** Se llama tras cualquier cambio (p. ej. para avisar a otros listados). */
  protected afterChange(): void {}
  /** Si la fila admite selección (p. ej. la cuenta propia no). */
  protected isSelectable(_item: T): boolean { return true; }

  private readonly search$ = new Subject<string>();
  private readonly reload$ = new Subject<void>();
  private readonly params = toSignal(this.route.queryParams, { initialValue: this.route.snapshot.queryParams });

  protected readonly query = computed(() => parseAdminListQuery(this.params(), this.filterKeys));
  protected readonly trashView = computed(() => this.query().trash);
  protected readonly search = computed(() => this.query().search);
  protected readonly page = computed(() => this.query().page);
  protected readonly sort = computed(() => this.query().sort ?? this.defaultSort);
  protected readonly dir = computed<SortDir>(() => this.query().dir ?? this.defaultDir);
  protected readonly filters = computed(() => this.query().filters);
  protected readonly hasFilters = computed(() => !!this.search() || Object.keys(this.filters()).length > 0);

  protected readonly items = signal<T[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(false);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly totalPages = computed(() => Math.ceil(this.total() / this.limit));

  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly selectedCount = computed(() => this.selected().size);
  protected readonly bulkBusy = signal(false);

  constructor() {
    this.search$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((term) => this.update({ search: term, page: 1 }, true));

    merge(
      toObservable(this.query).pipe(tap(() => this.clearSelection())),
      this.reload$.pipe(map(() => this.query())),
    )
      .pipe(
        switchMap((query) => this.load(query)),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  protected onSearch(value: string): void {
    this.search$.next(value.trim());
  }

  protected setTrashView(value: boolean): void {
    this.update({ trash: value, page: 1 });
  }

  protected onPage(page: number): void {
    this.update({ page });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** Pulsar la columna activa invierte el orden; otra columna ordena ascendente. */
  protected onSort(field: string): void {
    const dir: SortDir = this.sort() === field && this.dir() === 'asc' ? 'desc' : 'asc';
    const isDefault = field === this.defaultSort && dir === this.defaultDir;
    this.update({ sort: isDefault ? null : field, dir: isDefault ? null : dir, page: 1 });
  }

  protected setFilter(key: string, value: string): void {
    this.update({ filters: { ...this.filters(), [key]: value }, page: 1 });
  }

  protected clearFilters(): void {
    this.update({ search: '', filters: {}, page: 1 });
  }

  protected reload(): void {
    this.reload$.next();
  }

  protected retry(): void {
    this.reload();
  }

  // --- Selección ---

  protected isSelected(id: string): boolean {
    return this.selected().has(id);
  }

  protected toggleSelect(id: string): void {
    this.selected.update((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /** Marca o desmarca todas las filas de la página actual. */
  protected toggleAll(): void {
    const ids = this.items().filter((item) => this.isSelectable(item)).map((item) => item._id);
    const allSelected = ids.length > 0 && ids.every((id) => this.selected().has(id));
    this.selected.set(allSelected ? new Set() : new Set(ids));
  }

  protected clearSelection(): void {
    if (this.selected().size) this.selected.set(new Set());
  }

  /** Ejecuta la acción sobre los seleccionados y muestra cuántos se han aplicado y por qué fallaron los demás. */
  protected async runBulk(action: BulkAction): Promise<void> {
    const ids = [...this.selected()];
    if (!ids.length || this.bulkBusy()) return;

    const confirm = BULK_CONFIRM[action];
    if (confirm && !(await confirmAction({
      title: confirm.title,
      text: `Se aplicará a ${ids.length} ${this.entityPlural}.`,
      confirmText: confirm.confirmText,
    }))) return;

    const labels = new Map(this.items().map((item) => [item._id, this.labelOf(item)]));
    this.bulkBusy.set(true);
    try {
      const result = await firstValueFrom(this.bulkRequest(ids, action));
      showBulkResult(result, this.entityPlural, (id) => labels.get(id) ?? id);
      this.clearSelection();
      this.afterChange();
      this.reload();
    } catch (error) {
      showError(getErrorMessage(error));
    } finally {
      this.bulkBusy.set(false);
    }
  }

  // --- Interno ---

  protected toPageQuery(query: AdminListQuery): AdminPageQuery {
    return {
      search: query.search || undefined,
      view: query.trash ? 'trash' : 'catalog',
      page: query.page,
      limit: this.limit,
      sort: query.sort ?? this.defaultSort,
      dir: query.dir ?? this.defaultDir,
      filters: query.filters,
    };
  }

  private load(query: AdminListQuery) {
    this.loading.set(true);
    this.error.set(null);

    return this.fetchPage(this.toPageQuery(query)).pipe(
      tap((data) => {
        // Si la página ha quedado vacía (p. ej. tras borrar), se va a la última que tenga elementos.
        if (!data.items.length && query.page > 1) {
          this.update({ page: Math.max(1, Math.ceil(data.total / this.limit)) }, true);
          return;
        }
        this.items.set(data.items);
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

  protected update(changes: Partial<AdminListQuery>, replaceUrl = false): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: toAdminListParams({ ...this.query(), ...changes }, this.filterKeys),
      replaceUrl,
    });
  }
}
