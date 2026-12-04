import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CartItem } from '../../../../core/models/cart.model';
import { CheckoutService } from '../../../../core/services/checkout.service';
import { CartStore } from '../../../../core/store/cart.store';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { confirmAction, showSuccess } from '../../../../shared/utils/alert.util';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { formatPrecio } from '../../../../shared/utils/format.util';
import { placeholderImage } from '../../../../shared/utils/placeholder-image.util';

/** Carrito: líneas con portada, cantidad (+/-), eliminación y finalización de la compra. */
@Component({
  selector: 'app-cart-page',
  imports: [RouterLink, PageHeader, EmptyState, ErrorState],
  templateUrl: './cart.html',
})
export class CartPage {
  protected readonly store = inject(CartStore);
  private readonly checkoutService = inject(CheckoutService);
  private readonly router = inject(Router);
  protected readonly price = formatPrecio;
  protected readonly checkingOut = signal(false);
  protected readonly checkoutError = signal<string | null>(null);
  /** Clave del intento en curso: se reutiliza en los reintentos hasta que el checkout termina con éxito. */
  private checkoutKey: string | null = null;

  constructor() {
    void this.store.load();
  }

  protected async checkout(): Promise<void> {
    if (this.checkingOut()) return;

    this.checkingOut.set(true);
    this.checkoutError.set(null);
    this.checkoutKey ??= crypto.randomUUID();
    try {
      const { order } = await this.checkoutService.checkout(this.checkoutKey);
      this.checkoutKey = null;
      await this.store.load();
      await this.router.navigate(['/perfil/facturas', order.id], { queryParams: { pagar: 1 } });
    } catch (error) {
      this.checkoutError.set(getErrorMessage(error));
    } finally {
      this.checkingOut.set(false);
    }
  }

  protected imageOf(item: CartItem): string {
    return item.cover?.imageUrl || placeholderImage(item.printSlug, item.printName);
  }

  protected retry(): void {
    void this.store.load();
  }

  protected async emptyCart(): Promise<void> {
    const confirmed = await confirmAction({
      title: '¿Vaciar carrito?',
      text: 'Se eliminarán todas las impresiones del carrito.',
      confirmText: 'Sí, vaciar',
    });
    if (!confirmed) return;

    if (await this.store.empty()) showSuccess('El carrito se ha vaciado.');
  }
}
