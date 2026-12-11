import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom, Observable } from 'rxjs';
import { Category } from '../../../../core/models/category.model';
import { Impresion } from '../../../../core/models/impresion.model';
import { AdminPageQuery, BulkAction } from '../../../../core/models/page.model';
import { CategoriesService } from '../../../../core/services/categories.service';
import { ImpresionesService } from '../../../../core/services/impresiones.service';
import { DependencyRefreshStore } from '../../../../core/store/dependency-refresh.store';
import { AdminPagedList } from '../../../../shared/components/admin-list/admin-paged-list';
import { BulkActionBar } from '../../../../shared/components/bulk-action-bar/bulk-action-bar';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { Pagination } from '../../../../shared/components/pagination/pagination';
import { SearchInput } from '../../../../shared/components/search-input/search-input';
import { TableSkeleton } from '../../../../shared/components/skeleton/table-skeleton/table-skeleton';
import { confirmAction, showError, showSuccess } from '../../../../shared/utils/alert.util';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { ImpresionTable } from '../../components/impresion-table/impresion-table';

/** Catálogo de impresiones en el panel: búsqueda, filtros por categoría y estado, orden y acciones en bloque. */
@Component({
  selector: 'app-impresiones-list',
  imports: [RouterLink, TableSkeleton, ImpresionTable, EmptyState, ErrorState, PageHeader, Pagination, SearchInput, BulkActionBar],
  templateUrl: './impresiones-list.html',
})
export class ImpresionesListPage extends AdminPagedList<Impresion> {
  private readonly service = inject(ImpresionesService);
  private readonly categoriesService = inject(CategoriesService);
  private readonly dependencyRefresh = inject(DependencyRefreshStore);

  protected readonly defaultSort = 'name';
  protected override readonly filterKeys = ['categoryId', 'status', 'isActive'];
  protected readonly entityPlural = 'impresiones';
  protected readonly categories = signal<Category[]>([]);

  constructor() {
    super();
    firstValueFrom(this.categoriesService.getAll())
      .then((categories) => this.categories.set(categories))
      .catch(() => this.categories.set([]));
  }

  protected fetchPage(query: AdminPageQuery) { return this.service.getPage(query); }
  protected bulkRequest(ids: string[], action: BulkAction) { return this.service.bulk(ids, action); }
  protected labelOf(impresion: Impresion): string { return impresion.name; }
  protected override afterChange(): void { this.dependencyRefresh.notify('print'); }

  protected async delete(impresion: Impresion): Promise<void> {
    const confirmed = await confirmAction({
      title: '¿Eliminar impresión?',
      text: `"${impresion.name}" se eliminará (borrado lógico).`,
      confirmText: 'Sí, eliminar',
    });
    if (!confirmed) return;
    await this.apply(this.service.softDelete(impresion._id), 'La impresión se ha eliminado correctamente.');
  }

  protected toggleActive(impresion: Impresion): Promise<void> {
    return this.apply(
      this.service.toggleActive(impresion._id, !impresion.isActive),
      impresion.isActive ? 'La impresión se ha desactivado.' : 'La impresión se ha activado.',
    );
  }

  protected restore(impresion: Impresion): Promise<void> {
    return this.apply(this.service.restore(impresion._id), `"${impresion.name}" se ha restaurado correctamente.`);
  }

  private async apply(request: Observable<unknown>, message: string): Promise<void> {
    try {
      await firstValueFrom(request);
      showSuccess(message);
      this.afterChange();
      this.reload();
    } catch (error) {
      showError(getErrorMessage(error));
    }
  }
}
