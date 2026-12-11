import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { User, UserOverview, UserPayload, UserUpdatePayload } from '../models/user.model';
import { AdminPageQuery, BulkAction, BulkResult, Page, toPageParams } from '../models/page.model';
import { ApiService } from './api.service';

@Injectable({ providedIn: 'root' })
export class UsersService {
  private readonly api = inject(ApiService);
  private readonly resource = '/users';

  /** Con `search` (aunque sea vacío) es la búsqueda del panel de pedidos y no muestra el loader global. */
  getAll(search?: string): Observable<User[]> {
    const silent = search !== undefined;
    return this.api.get<User[]>(this.resource, search ? { search } : undefined, { silent });
  }
  getActive(): Observable<User[]> { return this.api.get<User[]>(`${this.resource}/active`); }
  getInactive(): Observable<User[]> { return this.api.get<User[]>(`${this.resource}/inactive`); }
  getSoftDeleted(): Observable<User[]> { return this.api.get<User[]>(`${this.resource}/soft-deleted`); }
  getById(id: string): Observable<User> { return this.api.get<User>(`${this.resource}/${id}`); }
  create(payload: UserPayload): Observable<User> { return this.api.post<User>(this.resource, payload); }
  update(id: string, payload: UserUpdatePayload): Observable<User> {
    return this.api.patch<User>(`${this.resource}/${id}`, payload);
  }
  toggleActive(id: string): Observable<User> {
    return this.api.patch<User>(`${this.resource}/${id}/active`, {});
  }
  softDelete(id: string): Observable<User> {
    return this.api.patch<User>(`${this.resource}/${id}/soft-delete`, {});
  }
  restore(id: string): Observable<User> {
    return this.api.patch<User>(`${this.resource}/${id}/restore`, {});
  }

  getPage(query: AdminPageQuery): Observable<Page<User>> {
    return this.api.get<Page<User>>(`${this.resource}/page`, toPageParams(query), { silent: true });
  }
  bulk(ids: string[], action: BulkAction): Observable<BulkResult> {
    return this.api.patch<BulkResult>(`${this.resource}/bulk`, { ids, action });
  }
  getOverview(id: string): Observable<UserOverview> {
    return this.api.get<UserOverview>(`${this.resource}/${id}/overview`);
  }
  /** Cierra todas las sesiones del usuario (refresh tokens y access tokens emitidos hasta ahora). */
  revokeSessions(id: string): Observable<{ message: string; revokedAt: string }> {
    return this.api.post<{ message: string; revokedAt: string }>(`${this.resource}/${id}/revoke-sessions`, {});
  }
}
