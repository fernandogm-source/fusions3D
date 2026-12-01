import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Cart, CartQuantityAction } from '../models/cart.model';
import { ApiService } from './api.service';

/**
 * Carrito del usuario logueado (`/api/cart`). Toda la lógica de precios y cantidades vive en el backend.
 * Las operaciones que modifican envían una `Idempotency-Key` por acción y, si se conoce,
 * la `version` del carrito que se está viendo (`If-Match`) para detectar cambios hechos en otro lugar.
 */
@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly api = inject(ApiService);

  get(): Observable<Cart> {
    return this.api.get<Cart>('/cart');
  }

  addItem(variantId: string, idempotencyKey: string, version?: number): Observable<Cart> {
    return this.api.post<Cart>('/cart/items', { variantId }, undefined, headers(idempotencyKey, version));
  }

  updateItem(variantId: string, action: CartQuantityAction, idempotencyKey: string, version?: number): Observable<Cart> {
    return this.api.patch<Cart>(`/cart/items/${variantId}`, { action }, headers(idempotencyKey, version));
  }

  removeItem(variantId: string, idempotencyKey: string, version?: number): Observable<Cart> {
    return this.api.delete<Cart>(`/cart/items/${variantId}`, headers(idempotencyKey, version));
  }

  clear(idempotencyKey: string, version?: number): Observable<Cart> {
    return this.api.delete<Cart>('/cart', headers(idempotencyKey, version));
  }
}

function headers(idempotencyKey: string, version?: number): Record<string, string> {
  return version === undefined
    ? { 'Idempotency-Key': idempotencyKey }
    : { 'Idempotency-Key': idempotencyKey, 'If-Match': String(version) };
}
