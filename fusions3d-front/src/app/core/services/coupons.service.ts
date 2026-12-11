import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Coupon, CouponPayload } from '../models/coupon.model';
import { AdminPageQuery, BulkAction, BulkResult, Page, toPageParams } from '../models/page.model';
import { ApiService } from './api.service';

/** Cupones de descuento del panel (`/api/coupons`). */
@Injectable({ providedIn: 'root' })
export class CouponsService {
  private readonly api = inject(ApiService);
  private readonly resource = '/coupons';

  getPage(query: AdminPageQuery): Observable<Page<Coupon>> {
    return this.api.get<Page<Coupon>>(`${this.resource}/page`, toPageParams(query), { silent: true });
  }
  getById(id: string): Observable<Coupon> { return this.api.get<Coupon>(`${this.resource}/${id}`); }
  create(payload: CouponPayload): Observable<Coupon> { return this.api.post<Coupon>(this.resource, payload); }
  update(id: string, payload: Partial<CouponPayload>): Observable<Coupon> {
    return this.api.patch<Coupon>(`${this.resource}/${id}`, payload);
  }
  toggleActive(id: string): Observable<Coupon> { return this.api.patch<Coupon>(`${this.resource}/${id}/active`, {}); }
  softDelete(id: string): Observable<Coupon> { return this.api.patch<Coupon>(`${this.resource}/${id}/soft-delete`, {}); }
  restore(id: string): Observable<Coupon> { return this.api.patch<Coupon>(`${this.resource}/${id}/restore`, {}); }
  bulk(ids: string[], action: BulkAction): Observable<BulkResult> {
    return this.api.patch<BulkResult>(`${this.resource}/bulk`, { ids, action });
  }
}
