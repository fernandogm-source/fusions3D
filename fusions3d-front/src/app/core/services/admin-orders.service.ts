import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AdminOrderDetail, AdminOrdersQuery, CheckoutOrdersResponse, FulfillmentStatus } from '../models/checkout.model';
import { ApiService } from './api.service';

/** Pedidos de todos los clientes para el panel de administración (`/api/orders`). */
@Injectable({ providedIn: 'root' })
export class AdminOrdersService {
  private readonly api = inject(ApiService);
  private readonly http = inject(HttpClient);

  list(query: AdminOrdersQuery): Promise<CheckoutOrdersResponse> {
    const params: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') params[key] = value;
    }
    return firstValueFrom(this.api.get<CheckoutOrdersResponse>('/orders', params, { silent: true }));
  }

  getOrder(id: string): Promise<AdminOrderDetail> {
    return firstValueFrom(this.api.get<AdminOrderDetail>(`/orders/${id}`));
  }

  advanceFulfillment(
    id: string,
    body: { status: FulfillmentStatus; trackingNumber?: string; carrier?: string; note?: string },
  ): Promise<AdminOrderDetail> {
    return firstValueFrom(this.api.patch<AdminOrderDetail>(`/orders/${id}/fulfillment`, body));
  }

  cancel(id: string, note?: string): Promise<AdminOrderDetail> {
    return firstValueFrom(this.api.patch<AdminOrderDetail>(`/orders/${id}/cancel`, note ? { note } : {}));
  }

  updateNotes(id: string, adminNotes: string): Promise<AdminOrderDetail> {
    return firstValueFrom(this.api.patch<AdminOrderDetail>(`/orders/${id}/notes`, { adminNotes }));
  }

  /** PDF de la factura (el token lo añade el interceptor). */
  downloadInvoice(id: string): Promise<Blob> {
    return firstValueFrom(this.http.get(`${environment.apiUrl}/orders/${id}/invoice.pdf`, { responseType: 'blob' }));
  }
}
