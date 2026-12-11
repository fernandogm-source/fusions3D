import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CheckoutOrderDetail, CheckoutOrdersResponse, CheckoutResult } from '../models/checkout.model';
import { ApiService } from './api.service';

/** Checkout y facturas del usuario autenticado (`/api/checkout`). */
@Injectable({ providedIn: 'root' })
export class CheckoutService {
  private readonly api = inject(ApiService);

  checkout(idempotencyKey: string): Promise<CheckoutResult> {
    return firstValueFrom(this.api.post<CheckoutResult>('/checkout', {}, undefined, { 'Idempotency-Key': idempotencyKey }));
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
}
