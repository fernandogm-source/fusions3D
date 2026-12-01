import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CartItem } from '../../../../core/models/cart.model';
import { CartStore } from '../../../../core/store/cart.store';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { confirmAction, showSuccess } from '../../../../shared/utils/alert.util';
import { formatPrecio } from '../../../../shared/utils/format.util';
import { placeholderImage } from '../../../../shared/utils/placeholder-image.util';

/** Carrito: líneas con portada, cantidad (+/-), eliminación y acceso al resumen. */
@Component({
  selector: 'app-cart-page',
  imports: [RouterLink, PageHeader, EmptyState, ErrorState],
  templateUrl: './cart.html',
})
export class CartPage {
  protected readonly store = inject(CartStore);
  protected readonly price = formatPrecio;

  constructor() {
    void this.store.load();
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
