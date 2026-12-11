import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { AdminStats, StatsRange } from '../models/admin-stats.model';
import { ApiService } from './api.service';

/** Métricas del inicio del panel (`/api/admin/stats`). */
@Injectable({ providedIn: 'root' })
export class AdminStatsService {
  private readonly api = inject(ApiService);

  getDashboard(range: StatsRange): Observable<AdminStats> {
    return this.api.get<AdminStats>('/admin/stats', { range }, { silent: true });
  }
}
