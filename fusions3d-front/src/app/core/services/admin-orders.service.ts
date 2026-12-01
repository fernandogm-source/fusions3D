import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AdminOrdersQuery, CheckoutOrderDetail, CheckoutOrdersResponse } from '../models/checkout.model';
import { ApiService } from './api.service';

/** Pedidos de cualquier usuario para el panel de administración (`/api/orders`). */
@Injectable({ providedIn: 'root' })
export class AdminOrdersService {
  private readonly api = inject(ApiService);

  listOrders(userId: string, query: AdminOrdersQuery): Promise<CheckoutOrdersResponse> {
    const params: Record<string, string | number> = { userId, page: query.page, limit: query.limit };
    if (query.code) params['code'] = query.code;
    if (query.from) params['from'] = query.from;
    if (query.to) params['to'] = query.to;

    return firstValueFrom(this.api.get<CheckoutOrdersResponse>('/orders', params, { silent: true }));
  }

  getOrder(id: string): Promise<CheckoutOrderDetail> {
    return firstValueFrom(this.api.get<CheckoutOrderDetail>(`/orders/${id}`));
  }
}
