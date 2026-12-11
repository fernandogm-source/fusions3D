import { DatePipe } from '@angular/common';
import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { User } from '../../../../core/models/user.model';
import { AdminTableBase } from '../../../../shared/components/admin-list/admin-table-base';
import { SortHeader } from '../../../../shared/components/sort-header/sort-header';

@Component({ selector: 'app-user-table', imports: [RouterLink, DatePipe, SortHeader], templateUrl: './user-table.html' })
export class UserTable extends AdminTableBase<User> {
  readonly users = input.required<User[]>();
  readonly rows = this.users;
  readonly currentUserId = input<string | null>(null);
  readonly trashView = input(false);
  readonly toggleActive = output<User>();
  readonly remove = output<User>();
  readonly restore = output<User>();

  protected isCurrentUser(user: User): boolean {
    return user._id === this.currentUserId();
  }
}
