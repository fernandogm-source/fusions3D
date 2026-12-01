import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CheckoutService } from '../../../../core/services/checkout.service';
import { CartStore } from '../../../../core/store/cart.store';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { formatPrecio } from '../../../../shared/utils/format.util';

/** Resumen del pedido. El checkout crea el pedido ya pagado y lleva a su factura. */
@Component({
  selector: 'app-cart-summary-page',
  imports: [RouterLink, PageHeader, EmptyState, ErrorState],
  templateUrl: './cart-summary.html',
})
export class CartSummaryPage {
  protected readonly store = inject(CartStore);
  private readonly checkoutService = inject(CheckoutService);
  private readonly router = inject(Router);
  protected readonly price = formatPrecio;
  protected readonly submitting = signal(false);
  protected readonly checkoutError = signal<string | null>(null);
  /** Clave del intento en curso: se reutiliza en los reintentos hasta que el checkout termina con éxito. */
  private checkoutKey: string | null = null;

  constructor() {
    void this.store.load();
  }

  protected retry(): void {
    void this.store.load();
  }

  protected async checkout(): Promise<void> {
    if (this.submitting()) return;

    this.submitting.set(true);
    this.checkoutError.set(null);
    this.checkoutKey ??= crypto.randomUUID();
    try {
      const { order } = await this.checkoutService.checkout(this.checkoutKey);
      this.checkoutKey = null;
      await this.store.load();
      await this.router.navigate(['/perfil/facturas', order.id]);
    } catch (error) {
      this.checkoutError.set(getErrorMessage(error));
    } finally {
      this.submitting.set(false);
    }
  }
}
