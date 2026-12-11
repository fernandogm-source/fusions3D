import { DatePipe } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, Injector, signal, viewChild } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  loadStripe,
  Stripe,
  StripeCardCvcElement,
  StripeCardExpiryElement,
  StripeCardNumberElement,
  StripeElements
} from '@stripe/stripe-js';
import { environment } from '../../../../../environments/environment';
import { CheckoutOrderDetail, CheckoutOrderItem } from '../../../../core/models/checkout.model';
import { CheckoutService } from '../../../../core/services/checkout.service';
import { PaymentService } from '../../../../core/services/payment.service';
import { AuthStore } from '../../../../core/store/auth.store';
import { CartStore } from '../../../../core/store/cart.store';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { confirmAction, showError, showSuccess, showSuccessDialog } from '../../../../shared/utils/alert.util';
import { readBlobError, saveBlob } from '../../../../shared/utils/download.util';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { formatPrecio } from '../../../../shared/utils/format.util';
import {
  fulfillmentBadge,
  fulfillmentLabel,
  historyLabel,
  orderStatusBadge,
  orderStatusLabel,
  ticketStatusLabel,
} from '../../../../shared/utils/order-status.util';
import { placeholderImage } from '../../../../shared/utils/placeholder-image.util';

const STRIPE_FIELD_STYLE = {
  base: {
    color: '#e9eef6',
    iconColor: '#9aa8bd',
    fontSize: '16px',
    '::placeholder': { color: '#64748b' }
  },
  invalid: { color: '#f87171', iconColor: '#f87171' }
};

/**
 * Resumen de un pedido de "Mis facturas". Solo accesible para el dueño del pedido
 * (el panel tiene su propio detalle en /admin/orders/:id).
 * Un pedido pendiente se paga desde un modal: el backend crea/reutiliza el PaymentIntent y confirma el pago.
 * Con `?pagar=1` (desde el carrito) el modal se abre al cargar. Un pedido pagado permite descargar la factura en PDF.
 */
@Component({
  selector: 'app-profile-invoice-detail',
  imports: [DatePipe, RouterLink, PageHeader, ErrorState],
  templateUrl: './profile-invoice-detail.html',
})
export class ProfileInvoiceDetailPage {
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(CheckoutService);
  private readonly paymentService = inject(PaymentService);
  private readonly auth = inject(AuthStore);
  private readonly cartStore = inject(CartStore);
  private readonly injector = inject(Injector);
  private readonly cardNumberHost = viewChild<ElementRef<HTMLDivElement>>('cardNumberHost');
  private readonly cardExpiryHost = viewChild<ElementRef<HTMLDivElement>>('cardExpiryHost');
  private readonly cardCvcHost = viewChild<ElementRef<HTMLDivElement>>('cardCvcHost');
  private readonly paymentDialog = viewChild<ElementRef<HTMLDialogElement>>('paymentDialog');
  private elements: StripeElements | null = null;
  private cardNumber: StripeCardNumberElement | null = null;
  private cardExpiry: StripeCardExpiryElement | null = null;
  private cardCvc: StripeCardCvcElement | null = null;
  private stripePromise: Promise<Stripe> | null = null;
  private autoOpenPayment = this.route.snapshot.queryParamMap.get('pagar') === '1';

  /** Solo puede pagar un cliente con rol USER. */
  protected readonly canPay = computed(() => !this.auth.isAdmin());
  protected readonly downloading = signal(false);
  protected readonly invoice = signal<CheckoutOrderDetail | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly paying = signal(false);
  protected readonly payError = signal<string | null>(null);
  protected readonly cancelling = signal(false);
  protected readonly price = formatPrecio;
  protected readonly statusLabel = orderStatusLabel;
  protected readonly statusBadge = orderStatusBadge;
  protected readonly ticketLabel = ticketStatusLabel;
  protected readonly fulfillmentLabel = fulfillmentLabel;
  protected readonly fulfillmentBadge = fulfillmentBadge;
  protected readonly historyLabel = historyLabel;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.destroyFields());
    void this.load();
  }

  protected imageOf(item: CheckoutOrderItem): string {
    return item.cover?.imageUrl || placeholderImage(item.variantId, item.printName ?? undefined);
  }

  protected retry(): void {
    void this.load();
  }

  protected openPayment(): void {
    this.payError.set(null);
    this.paymentDialog()?.nativeElement.showModal();
    void this.mountFields();
  }

  protected closePayment(): void {
    if (this.paying()) return;
    this.paymentDialog()?.nativeElement.close();
  }

  /** Impide cerrar con Escape mientras se procesa el pago. */
  protected onPaymentDialogCancel(event: Event): void {
    if (this.paying()) event.preventDefault();
  }

  protected async pay(): Promise<void> {
    const data = this.invoice();
    if (!data || !this.cardNumber || this.paying()) return;

    this.paying.set(true);
    this.payError.set(null);
    try {
      const intent = await this.paymentService.createIntent(data.order.id);

      if (intent.clientSecret) {
        const stripe = await this.getStripe();
        const { error } = await stripe.confirmCardPayment(intent.clientSecret, {
          payment_method: { card: this.cardNumber }
        });
        if (error) {
          this.payError.set(error.message ?? 'El pago no se ha completado');
          return;
        }
      }

      this.invoice.set(await this.paymentService.confirm(data.order.id));
      void this.cartStore.load();
      this.paymentDialog()?.nativeElement.close();
      this.destroyFields();
      await showSuccessDialog('Pagado correctamente', `El pedido ${data.order.code} ya está pagado.`);
    } catch (error) {
      this.payError.set(getErrorMessage(error));
    } finally {
      this.paying.set(false);
    }
  }

  /** Cancela el pedido pendiente tras confirmarlo. Si ya estaba pagado, se recarga para mostrarlo. */
  protected async cancelOrder(): Promise<void> {
    const data = this.invoice();
    if (!data || this.cancelling() || this.paying()) return;

    const confirmed = await confirmAction({
      title: 'Cancelar pedido',
      text: `Se cancelará el pedido ${data.order.code} y no se podrá pagar.`,
      confirmText: 'Cancelar pedido',
    });
    if (!confirmed) return;

    this.cancelling.set(true);
    try {
      this.invoice.set(await this.service.cancelOrder(data.order.id));
      showSuccess(`El pedido ${data.order.code} se ha cancelado.`);
    } catch {
      // El errorInterceptor ya muestra el aviso; se recarga por si el estado cambió (p. ej. ya pagado).
      void this.load();
    } finally {
      this.cancelling.set(false);
    }
  }

  protected async downloadInvoice(): Promise<void> {
    const data = this.invoice();
    if (!data || this.downloading()) return;

    this.downloading.set(true);
    try {
      const blob = await this.service.downloadInvoice(data.order.id);
      saveBlob(blob, `factura-${data.ticket?.number ?? data.order.code}.pdf`);
    } catch (error) {
      showError(getErrorMessage(await readBlobError(error)));
    } finally {
      this.downloading.set(false);
    }
  }

  private async load(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;

    this.loading.set(true);
    this.error.set(null);
    try {
      const data = await this.service.getOrder(id);
      this.invoice.set(data);

      if (this.autoOpenPayment && data.order.status === 'pending' && this.canPay()) {
        this.autoOpenPayment = false;
        afterNextRender(() => this.openPayment(), { injector: this.injector });
      }
    } catch (error) {
      this.error.set(getErrorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }

  /** Monta los tres campos (número, caducidad y CVC) a la vez, sin código postal. */
  private async mountFields(): Promise<void> {
    if (this.cardNumber) return;

    const hosts = [this.cardNumberHost(), this.cardExpiryHost(), this.cardCvcHost()];
    if (hosts.some((host) => !host)) return;

    const stripe = await this.getStripe();
    this.elements = stripe.elements();
    this.cardNumber = this.elements.create('cardNumber', { style: STRIPE_FIELD_STYLE, placeholder: '1234 1234 1234 1234' });
    this.cardExpiry = this.elements.create('cardExpiry', { style: STRIPE_FIELD_STYLE, placeholder: 'MM / AA' });
    this.cardCvc = this.elements.create('cardCvc', { style: STRIPE_FIELD_STYLE, placeholder: 'CVC' });

    this.cardNumber.mount(hosts[0]!.nativeElement);
    this.cardExpiry.mount(hosts[1]!.nativeElement);
    this.cardCvc.mount(hosts[2]!.nativeElement);
  }

  private destroyFields(): void {
    this.cardNumber?.destroy();
    this.cardExpiry?.destroy();
    this.cardCvc?.destroy();
    this.cardNumber = null;
    this.cardExpiry = null;
    this.cardCvc = null;
    this.elements = null;
  }

  /** Una única instancia de Stripe: los campos y la confirmación deben usar la misma. */
  private getStripe(): Promise<Stripe> {
    this.stripePromise ??= loadStripe(environment.stripePublishableKey).then((stripe) => {
      if (!stripe) {
        this.stripePromise = null;
        throw new Error('El pago no está disponible en este momento');
      }
      return stripe;
    });
    return this.stripePromise;
  }
}
