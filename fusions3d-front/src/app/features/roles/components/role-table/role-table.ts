import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Role } from '../../../../core/models/role.model';
import { AdminTableBase } from '../../../../shared/components/admin-list/admin-table-base';
import { SortHeader } from '../../../../shared/components/sort-header/sort-header';

@Component({ selector: 'app-role-table', imports: [RouterLink, SortHeader], templateUrl: './role-table.html' })
export class RoleTable extends AdminTableBase<Role> {
  readonly roles = input.required<Role[]>();
  readonly rows = this.roles;
  readonly trashView = input(false);
  readonly toggleActive = output<Role>();
  readonly remove = output<Role>();
  readonly restore = output<Role>();
}
