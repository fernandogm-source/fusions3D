import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Category } from '../../../../core/models/category.model';
import { AdminPageQuery, BulkAction } from '../../../../core/models/page.model';
import { CategoriesService } from '../../../../core/services/categories.service';
import { CategoriesStore } from '../../../../core/store/categories.store';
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
import { CategoryTable } from '../../components/category-table/category-table';

/** Categorías del panel: paginadas, ordenables, con filtros y acciones en bloque. */
@Component({
  selector: 'app-categories-list',
  imports: [RouterLink, CategoryTable, EmptyState, ErrorState, PageHeader, Pagination, SearchInput, TableSkeleton, BulkActionBar],
  templateUrl: './categories-list.html',
})
export class CategoriesListPage extends AdminPagedList<Category> {
  private readonly service = inject(CategoriesService);
  private readonly store = inject(CategoriesStore);
  private readonly dependencyRefresh = inject(DependencyRefreshStore);

  protected readonly defaultSort = 'name';
  protected override readonly filterKeys = ['status', 'isActive'];
  protected readonly entityPlural = 'categorías';

  protected fetchPage(query: AdminPageQuery) { return this.service.getPage(query); }
  protected bulkRequest(ids: string[], action: BulkAction) { return this.service.bulk(ids, action); }
  protected labelOf(category: Category): string { return category.name; }

  protected override afterChange(): void {
    this.dependencyRefresh.notify('category');
    void this.store.loadAll(true);
  }

  protected async remove(category: Category): Promise<void> {
    if (!(await confirmAction({ title: '¿Eliminar categoría?', text: `"${category.name}" se moverá a la papelera.`, confirmText: 'Sí, eliminar' }))) return;
    await this.apply(() => this.service.softDelete(category._id), 'Categoría eliminada.');
  }

  protected toggle(category: Category): Promise<void> {
    return this.apply(() => this.service.toggleActive(category._id), category.isActive ? 'Categoría desactivada.' : 'Categoría activada.');
  }

  protected restore(category: Category): Promise<void> {
    return this.apply(() => this.service.restore(category._id), 'Categoría restaurada.');
  }

  private async apply(request: () => ReturnType<CategoriesService['restore']>, message: string): Promise<void> {
    try {
      await firstValueFrom(request());
      showSuccess(message);
      this.afterChange();
      this.reload();
    } catch (error) {
      showError(getErrorMessage(error));
    }
  }
}
