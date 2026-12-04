import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CheckoutOrderDetail, PaymentIntentResult } from '../models/checkout.model';
import { ApiService } from './api.service';

/** Pagos de un pedido pendiente (`/api/payments`). El backend decide el estado; Stripe solo confirma el cobro. */
@Injectable({ providedIn: 'root' })
export class PaymentService {
  private readonly api = inject(ApiService);

  createIntent(orderId: string): Promise<PaymentIntentResult> {
    return firstValueFrom(this.api.post<PaymentIntentResult>(`/payments/${orderId}/intent`, {}));
  }

  confirm(orderId: string): Promise<CheckoutOrderDetail> {
    return firstValueFrom(this.api.post<CheckoutOrderDetail>(`/payments/${orderId}/confirm`, {}));
  }
}
