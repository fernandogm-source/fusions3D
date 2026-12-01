import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom, Observable, TimeoutError } from 'rxjs';
import { Cart } from '../models/cart.model';
import { CartService } from '../services/cart.service';
import { confirmAction, showSuccess } from '../../shared/utils/alert.util';
import { getErrorMessage } from '../../shared/utils/error-message.util';
import { AuthStore } from './auth.store';

const MAX_ATTEMPTS = 3;

type CartRequest = (idempotencyKey: string, version: number | undefined) => Observable<Cart>;

/**
 * Estado del carrito. Guarda la última respuesta del backend: no calcula precios ni totales.
 * Los errores de la API los muestra el errorInterceptor, así que aquí solo se gestiona el estado.
 *
 * Cada acción del usuario genera una `Idempotency-Key` que se reutiliza en sus reintentos.
 * Las mutaciones se ejecutan en serie para que las respuestas lleguen en el mismo orden en que se enviaron.
 */
@Injectable({ providedIn: 'root' })
export class CartStore {
  private readonly service = inject(CartService);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);

  private readonly _cart = signal<Cart | null>(null);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _pendingId = signal<string | null>(null);
  private queue: Promise<unknown> = Promise.resolve();

  readonly cart = this._cart.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  readonly pendingId = this._pendingId.asReadonly();
  readonly items = computed(() => this._cart()?.items ?? []);
  readonly totalItems = computed(() => this._cart()?.totalItems ?? 0);
  readonly totalPrice = computed(() => this._cart()?.totalPrice ?? 0);

  async load(): Promise<void> {
    await this.auth.restoreSession();
    if (!this.auth.isAuthenticated()) {
      this.clear();
      return;
    }

    this._loading.set(true);
    this._error.set(null);
    try {
      this._cart.set(await firstValueFrom(this.service.get()));
    } catch (error) {
      this._error.set(getErrorMessage(error));
    } finally {
      this._loading.set(false);
    }
  }

  clear(): void {
    this._cart.set(null);
    this._error.set(null);
  }

  /** Añade la variante seleccionada. Sin sesión, lleva al login y vuelve a `returnUrl`. */
  async add(variantId: string, returnUrl: string): Promise<void> {
    await this.auth.restoreSession();
    if (!this.auth.isAuthenticated()) {
      const goToLogin = await confirmAction({
        title: 'Inicia sesión',
        text: 'Necesitas iniciar sesión para añadir impresiones al carrito.',
        confirmText: 'Iniciar sesión',
      });
      if (goToLogin) void this.router.navigate(['/login'], { queryParams: { returnUrl } });
      return;
    }

    if (await this.mutate(variantId, (key, version) => this.service.addItem(variantId, key, version))) {
      showSuccess('La impresión se ha añadido al carrito.');
    }
  }

  increment(variantId: string): Promise<boolean> {
    return this.mutate(variantId, (key, version) => this.service.updateItem(variantId, 'increment', key, version));
  }

  decrement(variantId: string): Promise<boolean> {
    return this.mutate(variantId, (key, version) => this.service.updateItem(variantId, 'decrement', key, version));
  }

  remove(variantId: string): Promise<boolean> {
    return this.mutate(variantId, (key, version) => this.service.removeItem(variantId, key, version));
  }

  empty(): Promise<boolean> {
    return this.mutate('all', (key, version) => this.service.clear(key, version));
  }

  private mutate(variantId: string, request: CartRequest): Promise<boolean> {
    const run = this.queue.then(() => this.send(variantId, request));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async send(variantId: string, request: CartRequest): Promise<boolean> {
    const idempotencyKey = crypto.randomUUID();
    const version = this._cart()?.version;
    this._pendingId.set(variantId);
    try {
      this._cart.set(await this.withRetries(() => firstValueFrom(request(idempotencyKey, version))));
      return true;
    } catch {
      await this.refresh();
      return false;
    } finally {
      this._pendingId.set(null);
    }
  }

  /** Tras un fallo, la vista puede estar desfasada (p. ej. la línea se cambió en otra pestaña): se vuelve a pedir el carrito real. */
  private async refresh(): Promise<void> {
    try {
      this._cart.set(await firstValueFrom(this.service.get()));
    } catch {
      // Si tampoco responde el servidor, se mantiene el último estado conocido.
    }
  }

  private async withRetries<T>(operation: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await operation();
      } catch (error) {
        if (attempt >= MAX_ATTEMPTS || !isRetryable(error)) throw error;
        await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
      }
    }
  }
}

/** Solo se reintenta ante fallos de red, timeout o errores 5xx. Nunca ante 4xx. */
function isRetryable(error: unknown): boolean {
  if (error instanceof TimeoutError) return true;
  return error instanceof HttpErrorResponse && (error.status === 0 || error.status >= 500);
}
