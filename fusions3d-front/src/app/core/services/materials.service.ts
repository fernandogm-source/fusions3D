import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Material, MaterialPayload, MaterialUpdatePayload } from '../models/material.model';
import { AdminPageQuery, BulkAction, BulkResult, Page, toPageParams } from '../models/page.model';
import { ApiService } from './api.service';

@Injectable({ providedIn: 'root' })
export class MaterialsService {
  private readonly api = inject(ApiService);
  private readonly resource = '/materials';

  getAll(): Observable<Material[]> { return this.api.get<Material[]>(this.resource); }
  getActive(): Observable<Material[]> { return this.api.get<Material[]>(`${this.resource}/active`); }
  getInactive(): Observable<Material[]> { return this.api.get<Material[]>(`${this.resource}/inactive`); }
  getSoftDeleted(): Observable<Material[]> { return this.api.get<Material[]>(`${this.resource}/soft-deleted`); }
  getById(id: string): Observable<Material> { return this.api.get<Material>(`${this.resource}/${id}`); }
  create(payload: MaterialPayload): Observable<Material> { return this.api.post<Material>(this.resource, payload); }
  update(id: string, payload: MaterialUpdatePayload): Observable<Material> {
    return this.api.patch<Material>(`${this.resource}/${id}`, payload);
  }
  toggleActive(id: string): Observable<Material> {
    return this.api.patch<Material>(`${this.resource}/${id}/active`, {});
  }
  softDelete(id: string): Observable<Material> {
    return this.api.patch<Material>(`${this.resource}/${id}/soft-delete`, {});
  }
  restore(id: string): Observable<Material> {
    return this.api.patch<Material>(`${this.resource}/${id}/restore`, {});
  }

  getPage(query: AdminPageQuery): Observable<Page<Material>> {
    return this.api.get<Page<Material>>(`${this.resource}/page`, toPageParams(query), { silent: true });
  }
  bulk(ids: string[], action: BulkAction): Observable<BulkResult> {
    return this.api.patch<BulkResult>(`${this.resource}/bulk`, { ids, action });
  }
}
