import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CartStore } from '../../../../core/store/cart.store';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { formatPrecio } from '../../../../shared/utils/format.util';

/** Resumen del pedido. El checkout todavía no está disponible. */
@Component({
  selector: 'app-cart-summary-page',
  imports: [RouterLink, PageHeader, EmptyState, ErrorState],
  templateUrl: './cart-summary.html',
})
export class CartSummaryPage {
  protected readonly store = inject(CartStore);
  protected readonly price = formatPrecio;

  constructor() {
    void this.store.load();
  }

  protected retry(): void {
    void this.store.load();
  }
}
