import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { CheckoutOrderDetail, CheckoutOrdersResponse, CheckoutRequest, CheckoutResult } from '../models/checkout.model';
import { CouponPreview } from '../models/coupon.model';
import { ApiService } from './api.service';

/** Checkout y facturas del usuario autenticado (`/api/checkout`). */
@Injectable({ providedIn: 'root' })
export class CheckoutService {
  private readonly api = inject(ApiService);
  private readonly http = inject(HttpClient);

  /** Crea el pedido. Admite un cupón (uno por pedido) y la dirección del perfil a usar. */
  checkout(idempotencyKey: string, request: CheckoutRequest = {}): Promise<CheckoutResult> {
    return firstValueFrom(this.api.post<CheckoutResult>('/checkout', request, undefined, { 'Idempotency-Key': idempotencyKey }));
  }

  /** Calcula el descuento de un cupón sobre el carrito actual sin aplicarlo. */
  previewCoupon(code: string): Promise<CouponPreview> {
    return firstValueFrom(this.api.post<CouponPreview>('/checkout/coupon/preview', { code }));
  }

  listOrders(page: number, limit: number): Promise<CheckoutOrdersResponse> {
    return firstValueFrom(this.api.get<CheckoutOrdersResponse>('/checkout/orders', { page, limit }));
  }

  getOrder(id: string): Promise<CheckoutOrderDetail> {
    return firstValueFrom(this.api.get<CheckoutOrderDetail>(`/checkout/orders/${id}`));
  }

  /** Cancela un pedido pendiente. Devuelve el detalle actualizado. */
  cancelOrder(id: string): Promise<CheckoutOrderDetail> {
    return firstValueFrom(this.api.post<CheckoutOrderDetail>(`/checkout/orders/${id}/cancel`, {}));
  }

  /** PDF de la factura de un pedido pagado. */
  downloadInvoice(id: string): Promise<Blob> {
    return firstValueFrom(this.http.get(`${environment.apiUrl}/checkout/orders/${id}/invoice.pdf`, { responseType: 'blob' }));
  }
}
