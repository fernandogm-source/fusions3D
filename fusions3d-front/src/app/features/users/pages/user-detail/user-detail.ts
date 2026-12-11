import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuditLog } from '../../../../core/models/audit-log.model';
import { AUDIT_ACTIONS } from '../../../../core/models/audit-log.model';
import { UserOverview } from '../../../../core/models/user.model';
import { AuditLogsService } from '../../../../core/services/audit-logs.service';
import { UsersService } from '../../../../core/services/users.service';
import { AuthStore } from '../../../../core/store/auth.store';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { UserAvatar } from '../../../../shared/components/user-avatar/user-avatar';
import { confirmAction, showSuccess } from '../../../../shared/utils/alert.util';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { formatPrecio } from '../../../../shared/utils/format.util';
import { fulfillmentLabel, orderStatusBadge, orderStatusLabel } from '../../../../shared/utils/order-status.util';
import { AuditChanges } from '../../../audit/components/audit-changes/audit-changes';

type Tab = 'summary' | 'orders' | 'reviews' | 'sessions' | 'activity';

/** Ficha de un usuario: perfil, compras, comentarios, sesiones abiertas y cambios hechos sobre su cuenta. */
@Component({
  selector: 'app-user-detail',
  imports: [DatePipe, RouterLink, PageHeader, ErrorState, UserAvatar, AuditChanges],
  templateUrl: './user-detail.html',
})
export class UserDetailPage {
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(UsersService);
  private readonly auditService = inject(AuditLogsService);
  private readonly auth = inject(AuthStore);

  protected readonly id = this.route.snapshot.paramMap.get('id') ?? '';
  protected readonly data = signal<UserOverview | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly revoking = signal(false);
  protected readonly tab = signal<Tab>('summary');
  protected readonly activity = signal<AuditLog[] | null>(null);
  protected readonly activityError = signal<string | null>(null);
  protected readonly expandedLog = signal<string | null>(null);

  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'summary', label: 'Resumen' },
    { id: 'orders', label: 'Pedidos' },
    { id: 'reviews', label: 'Comentarios' },
    { id: 'sessions', label: 'Sesiones' },
    { id: 'activity', label: 'Actividad' },
  ];

  protected readonly isSelf = computed(() => this.auth.user()?.id === this.id);
  protected readonly initial = computed(() => this.data()?.user.username.charAt(0).toUpperCase() ?? '');
  protected readonly stars = (rating: number) => '★'.repeat(rating) + '☆'.repeat(5 - rating);
  protected readonly price = formatPrecio;
  protected readonly statusLabel = orderStatusLabel;
  protected readonly statusBadge = orderStatusBadge;
  protected readonly fulfillmentLabel = fulfillmentLabel;
  protected readonly actions = AUDIT_ACTIONS;

  constructor() {
    void this.load();
  }

  protected retry(): void {
    void this.load();
  }

  protected selectTab(tab: Tab): void {
    this.tab.set(tab);
    if (tab === 'activity' && this.activity() === null) void this.loadActivity();
  }

  protected toggleLog(id: string): void {
    this.expandedLog.update((current) => (current === id ? null : id));
  }

  protected async revokeSessions(): Promise<void> {
    const user = this.data()?.user;
    if (!user || this.revoking()) return;

    const confirmed = await confirmAction({
      title: `¿Cerrar todas las sesiones de ${user.username}?`,
      text: this.isSelf()
        ? 'También se cerrará tu sesión actual y tendrás que volver a iniciar sesión.'
        : 'Tendrá que volver a iniciar sesión en todos sus dispositivos.',
      confirmText: 'Sí, cerrar sesiones',
    });
    if (!confirmed) return;

    this.revoking.set(true);
    try {
      await firstValueFrom(this.service.revokeSessions(this.id));
      showSuccess('Se han cerrado todas las sesiones.');
      this.activity.set(null);
      if (!this.isSelf()) await this.load();
    } catch {
      // El errorInterceptor ya muestra el aviso.
    } finally {
      this.revoking.set(false);
    }
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.data.set(await firstValueFrom(this.service.getOverview(this.id)));
    } catch (error) {
      this.error.set(getErrorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }

  private async loadActivity(): Promise<void> {
    this.activityError.set(null);
    try {
      const page = await firstValueFrom(this.auditService.getPage({ entity: 'User', entityId: this.id, page: 1, limit: 50 }));
      this.activity.set(page.items);
    } catch (error) {
      this.activityError.set(getErrorMessage(error));
      this.activity.set([]);
    }
  }
}
