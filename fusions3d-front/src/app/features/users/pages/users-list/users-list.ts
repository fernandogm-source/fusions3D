import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom, Observable } from 'rxjs';
import { AdminPageQuery, BulkAction } from '../../../../core/models/page.model';
import { User } from '../../../../core/models/user.model';
import { UsersService } from '../../../../core/services/users.service';
import { AuthStore } from '../../../../core/store/auth.store';
import { RolesStore } from '../../../../core/store/roles.store';
import { UsersStore } from '../../../../core/store/users.store';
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
import { UserTable } from '../../components/user-table/user-table';

/** Usuarios del panel: búsqueda por email, usuario o nombre; filtros por rol y estado; acciones en bloque. */
@Component({
  selector: 'app-users-list',
  imports: [RouterLink, UserTable, EmptyState, ErrorState, PageHeader, Pagination, SearchInput, TableSkeleton, BulkActionBar],
  templateUrl: './users-list.html',
})
export class UsersListPage extends AdminPagedList<User> {
  private readonly service = inject(UsersService);
  private readonly store = inject(UsersStore);
  protected readonly roles = inject(RolesStore);
  protected readonly auth = inject(AuthStore);

  protected readonly defaultSort = 'email';
  protected override readonly filterKeys = ['roleId', 'isActive'];
  protected readonly entityPlural = 'usuarios';

  constructor() {
    super();
    void this.roles.loadAll();
  }

  protected fetchPage(query: AdminPageQuery) { return this.service.getPage(query); }
  protected bulkRequest(ids: string[], action: BulkAction) { return this.service.bulk(ids, action); }
  protected labelOf(user: User): string { return user.username; }
  protected override isSelectable(user: User): boolean { return user._id !== this.auth.user()?.id; }

  protected override afterChange(): void {
    void this.store.loadAll(true);
  }

  protected async remove(user: User): Promise<void> {
    if (!(await confirmAction({ title: '¿Eliminar usuario?', text: `"${user.username}" se moverá a la papelera.`, confirmText: 'Sí, eliminar' }))) return;
    await this.apply(this.service.softDelete(user._id), 'Usuario eliminado.');
  }

  protected toggle(user: User): Promise<void> {
    return this.apply(this.service.toggleActive(user._id), user.isActive ? 'Usuario desactivado.' : 'Usuario activado.');
  }

  protected restore(user: User): Promise<void> {
    return this.apply(this.service.restore(user._id), 'Usuario restaurado.');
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
