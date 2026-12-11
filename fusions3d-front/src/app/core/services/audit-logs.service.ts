import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { AuditLog } from '../models/audit-log.model';
import { Page } from '../models/page.model';
import { ApiService } from './api.service';

export interface AuditLogsQuery {
  page: number;
  limit: number;
  search?: string;
  entity?: string;
  entityId?: string;
  action?: string;
  actorId?: string;
  from?: string;
  to?: string;
}

/** Registro de auditoría del panel (`/api/audit-logs`). */
@Injectable({ providedIn: 'root' })
export class AuditLogsService {
  private readonly api = inject(ApiService);

  getPage(query: AuditLogsQuery): Observable<Page<AuditLog>> {
    const params: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') params[key] = value;
    }
    return this.api.get<Page<AuditLog>>('/audit-logs', params, { silent: true });
  }
}
