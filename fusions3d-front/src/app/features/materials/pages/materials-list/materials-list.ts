import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom, Observable } from 'rxjs';
import { Material } from '../../../../core/models/material.model';
import { AdminPageQuery, BulkAction } from '../../../../core/models/page.model';
import { MaterialsService } from '../../../../core/services/materials.service';
import { MaterialsStore } from '../../../../core/store/materials.store';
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
import { MaterialTable } from '../../components/material-table/material-table';

/** Materiales del panel: paginados, ordenables, con filtros y acciones en bloque. */
@Component({
  selector: 'app-materials-list',
  imports: [RouterLink, MaterialTable, EmptyState, ErrorState, PageHeader, Pagination, SearchInput, TableSkeleton, BulkActionBar],
  templateUrl: './materials-list.html',
})
export class MaterialsListPage extends AdminPagedList<Material> {
  private readonly service = inject(MaterialsService);
  private readonly store = inject(MaterialsStore);
  private readonly dependencyRefresh = inject(DependencyRefreshStore);

  protected readonly defaultSort = 'name';
  protected override readonly filterKeys = ['isActive'];
  protected readonly entityPlural = 'materiales';

  protected fetchPage(query: AdminPageQuery) { return this.service.getPage(query); }
  protected bulkRequest(ids: string[], action: BulkAction) { return this.service.bulk(ids, action); }
  protected labelOf(item: Material): string { return item.name; }

  protected override afterChange(): void {
    this.dependencyRefresh.notify('material');
    void this.store.loadAll(true);
  }

  protected async remove(item: Material): Promise<void> {
    if (!(await confirmAction({ title: '¿Eliminar material?', text: `"${item.name}" se moverá a la papelera.`, confirmText: 'Sí, eliminar' }))) return;
    await this.apply(this.service.softDelete(item._id), 'Material eliminado.');
  }

  protected toggle(item: Material): Promise<void> {
    return this.apply(this.service.toggleActive(item._id), item.isActive ? 'Material desactivado.' : 'Material activado.');
  }

  protected restore(item: Material): Promise<void> {
    return this.apply(this.service.restore(item._id), 'Material restaurado.');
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
