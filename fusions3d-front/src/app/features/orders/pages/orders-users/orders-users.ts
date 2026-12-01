import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { debounceTime, distinctUntilChanged, firstValueFrom, Subject } from 'rxjs';
import { User } from '../../../../core/models/user.model';
import { UsersService } from '../../../../core/services/users.service';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';

/** Primer nivel de "Pedidos": buscador de usuarios. Al elegir uno se abren sus pedidos. */
@Component({
  selector: 'app-orders-users',
  imports: [EmptyState, ErrorState, PageHeader],
  templateUrl: './orders-users.html',
})
export class OrdersUsersPage {
  private readonly usersService = inject(UsersService);
  private readonly router = inject(Router);
  private readonly search$ = new Subject<string>();

  protected readonly loading = signal(false);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly users = signal<User[]>([]);
  private readonly term = signal('');
  private lastRequest = 0;

  constructor() {
    this.search$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((term) => void this.load(term));
    void this.load('');
  }

  protected onSearch(value: string): void {
    this.search$.next(value.trim());
  }

  protected retry(): void {
    void this.load(this.term());
  }

  protected open(user: User): void {
    void this.router.navigate(['/admin/orders/users', user._id]);
  }

  private async load(term: string): Promise<void> {
    const request = ++this.lastRequest;
    this.term.set(term);
    this.loading.set(true);
    this.error.set(null);
    try {
      const users = await firstValueFrom(this.usersService.getAll(term));
      if (request !== this.lastRequest) return;
      this.users.set(users);
      this.loaded.set(true);
    } catch (error) {
      if (request === this.lastRequest) this.error.set(getErrorMessage(error));
    } finally {
      if (request === this.lastRequest) this.loading.set(false);
    }
  }
}
