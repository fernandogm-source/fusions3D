import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CartItem } from '../../../../core/models/cart.model';
import { CouponPreview } from '../../../../core/models/coupon.model';
import { CheckoutService } from '../../../../core/services/checkout.service';
import { CartStore } from '../../../../core/store/cart.store';
import { ProfileStore } from '../../../../core/store/profile.store';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { confirmAction, showSuccess } from '../../../../shared/utils/alert.util';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { formatPrecio } from '../../../../shared/utils/format.util';
import { placeholderImage } from '../../../../shared/utils/placeholder-image.util';

/**
 * Carrito: líneas con portada, cantidad (+/-), eliminación y finalización de la compra.
 * Para finalizar hace falta una dirección de envío del perfil; se puede aplicar un cupón (uno por pedido).
 */
@Component({
  selector: 'app-cart-page',
  imports: [RouterLink, PageHeader, EmptyState, ErrorState],
  templateUrl: './cart.html',
})
export class CartPage {
  protected readonly store = inject(CartStore);
  protected readonly profile = inject(ProfileStore);
  private readonly checkoutService = inject(CheckoutService);
  private readonly router = inject(Router);
  protected readonly price = formatPrecio;
  protected readonly checkingOut = signal(false);
  protected readonly checkoutError = signal<string | null>(null);
  /**
   * Clave del intento en curso: se reutiliza en los reintentos hasta que el checkout termina con éxito.
   * Si cambian el cupón o la dirección, la petición es otra y se usa una clave nueva.
   */
  private checkoutKey: string | null = null;
  private checkoutBody: string | null = null;

  // Dirección de envío
  protected readonly addresses = computed(() => (this.profile.profile()?.addresses ?? []).filter((address) => address._id));
  private readonly chosenAddressId = signal<string | null>(null);
  protected readonly addressId = computed(() => {
    const chosen = this.chosenAddressId();
    const addresses = this.addresses();
    if (chosen && addresses.some((address) => address._id === chosen)) return chosen;
    return (addresses.find((address) => address.isDefault) ?? addresses[0])?._id ?? null;
  });

  // Cupón
  protected readonly couponCode = signal('');
  protected readonly coupon = signal<CouponPreview | null>(null);
  protected readonly couponError = signal<string | null>(null);
  protected readonly applyingCoupon = signal(false);
  protected readonly total = computed(() => this.coupon()?.total ?? this.store.totalPrice());

  constructor() {
    void this.store.load();
    if (!this.profile.profile()) void this.profile.load();

    // Si cambia el carrito, el descuento se recalcula (o se quita si el cupón deja de valer).
    effect(() => {
      const subtotal = this.store.totalPrice();
      untracked(() => {
        const applied = this.coupon();
        if (applied && applied.subtotal !== subtotal) void this.previewCoupon(applied.code, true);
      });
    });
  }

  protected selectAddress(id: string): void {
    this.chosenAddressId.set(id);
  }

  protected async applyCoupon(): Promise<void> {
    const code = this.couponCode().trim().toUpperCase();
    if (!code || this.applyingCoupon()) return;
    await this.previewCoupon(code, false);
  }

  protected removeCoupon(): void {
    this.coupon.set(null);
    this.couponCode.set('');
    this.couponError.set(null);
  }

  protected async checkout(): Promise<void> {
    if (this.checkingOut()) return;

    if (!this.addressId()) {
      this.checkoutError.set('Añade una dirección de envío en tu perfil para finalizar la compra.');
      return;
    }

    const request = {
      addressId: this.addressId()!,
      ...(this.coupon() ? { couponCode: this.coupon()!.code } : {}),
    };
    const body = JSON.stringify(request);
    if (body !== this.checkoutBody) {
      this.checkoutKey = null;
      this.checkoutBody = body;
    }

    this.checkingOut.set(true);
    this.checkoutError.set(null);
    this.checkoutKey ??= crypto.randomUUID();
    try {
      const { order } = await this.checkoutService.checkout(this.checkoutKey, request);
      this.checkoutKey = null;
      this.checkoutBody = null;
      this.coupon.set(null);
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

  private async previewCoupon(code: string, silent: boolean): Promise<void> {
    this.applyingCoupon.set(true);
    this.couponError.set(null);
    try {
      this.coupon.set(await this.checkoutService.previewCoupon(code));
      this.couponCode.set(code);
    } catch (error) {
      this.coupon.set(null);
      this.couponError.set(silent ? `El cupón ${code} ya no se puede aplicar: ${getErrorMessage(error)}` : getErrorMessage(error));
    } finally {
      this.applyingCoupon.set(false);
    }
  }
}
