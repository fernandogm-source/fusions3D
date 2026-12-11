import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom, Observable } from 'rxjs';
import { Role } from '../../../../core/models/role.model';
import { AdminPageQuery, BulkAction } from '../../../../core/models/page.model';
import { RolesService } from '../../../../core/services/roles.service';
import { RolesStore } from '../../../../core/store/roles.store';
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
import { RoleTable } from '../../components/role-table/role-table';

/** Roles del panel: paginados, ordenables, con filtros y acciones en bloque. */
@Component({
  selector: 'app-roles-list',
  imports: [RouterLink, RoleTable, EmptyState, ErrorState, PageHeader, Pagination, SearchInput, TableSkeleton, BulkActionBar],
  templateUrl: './roles-list.html',
})
export class RolesListPage extends AdminPagedList<Role> {
  private readonly service = inject(RolesService);
  private readonly store = inject(RolesStore);
  private readonly dependencyRefresh = inject(DependencyRefreshStore);

  protected readonly defaultSort = 'name';
  protected override readonly filterKeys = ['isActive'];
  protected readonly entityPlural = 'roles';

  protected fetchPage(query: AdminPageQuery) { return this.service.getPage(query); }
  protected bulkRequest(ids: string[], action: BulkAction) { return this.service.bulk(ids, action); }
  protected labelOf(item: Role): string { return item.name; }

  protected override afterChange(): void {
    this.dependencyRefresh.notify('role');
    void this.store.loadAll(true);
  }

  protected async remove(item: Role): Promise<void> {
    if (!(await confirmAction({ title: '¿Eliminar rol?', text: `"${item.name}" se moverá a la papelera.`, confirmText: 'Sí, eliminar' }))) return;
    await this.apply(this.service.softDelete(item._id), 'Rol eliminado.');
  }

  protected toggle(item: Role): Promise<void> {
    return this.apply(this.service.toggleActive(item._id), item.isActive ? 'Rol desactivado.' : 'Rol activado.');
  }

  protected restore(item: Role): Promise<void> {
    return this.apply(this.service.restore(item._id), 'Rol restaurado.');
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
