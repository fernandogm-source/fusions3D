import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Coupon, CouponPayload, CouponType } from '../../../../core/models/coupon.model';
import { CouponsService } from '../../../../core/services/coupons.service';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { showError, showSuccess } from '../../../../shared/utils/alert.util';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { formatPrecio } from '../../../../shared/utils/format.util';

/** `datetime-local` trabaja en hora local sin zona: se convierte a/desde ISO. */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function fromLocalInput(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}

function datesInOrder(group: AbstractControl): ValidationErrors | null {
  const { startsAt, expiresAt } = group.value as { startsAt: string; expiresAt: string };
  return startsAt && expiresAt && startsAt >= expiresAt ? { dateOrder: true } : null;
}

/** Alta y edición de cupones (misma pantalla; con `:id` edita). */
@Component({
  selector: 'app-coupon-edit',
  imports: [ReactiveFormsModule, RouterLink, PageHeader, ErrorState],
  templateUrl: './coupon-edit.html',
})
export class CouponEditPage {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly service = inject(CouponsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly id = this.route.snapshot.paramMap.get('id');
  protected readonly coupon = signal<Coupon | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);

  protected readonly form = this.fb.group({
    code: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(30), Validators.pattern(/^[A-Za-z0-9_-]+$/)]],
    description: ['', [Validators.maxLength(200)]],
    type: ['percent' as CouponType, [Validators.required]],
    value: [10, [Validators.required, Validators.min(0.01)]],
    minOrderAmount: [0, [Validators.min(0)]],
    maxDiscount: [null as number | null, [Validators.min(0.01)]],
    startsAt: [''],
    expiresAt: [''],
    maxUses: [null as number | null, [Validators.min(1)]],
    maxUsesPerUser: [1, [Validators.required, Validators.min(1)]],
    isActive: [true],
  }, { validators: [datesInOrder] });

  private readonly formValue = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  protected readonly isPercent = computed(() => this.formValue().type === 'percent');

  /** Ejemplo del descuento sobre un carrito de 50 € para que el admin vea el efecto. */
  protected readonly example = computed(() => {
    const value = this.formValue();
    const subtotal = 50;
    let discount = value.type === 'percent' ? subtotal * ((value.value ?? 0) / 100) : (value.value ?? 0);
    if (value.type === 'percent' && value.maxDiscount) discount = Math.min(discount, value.maxDiscount);
    discount = Math.min(Math.max(discount, 0), subtotal);
    return `Con un carrito de ${formatPrecio(subtotal)}: −${formatPrecio(discount)} → ${formatPrecio(subtotal - discount)}`;
  });

  constructor() {
    if (this.id) void this.load(this.id);
  }

  protected hasError(name: string): boolean {
    const control = this.form.get(name);
    return !!control && control.invalid && (control.dirty || control.touched);
  }

  protected async save(): Promise<void> {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();
    if (raw.type === 'percent' && raw.value > 100) {
      showError('Un porcentaje no puede superar el 100 %.');
      return;
    }

    const payload: CouponPayload = {
      code: raw.code.trim().toUpperCase(),
      description: raw.description.trim(),
      type: raw.type,
      value: Number(raw.value),
      minOrderAmount: Number(raw.minOrderAmount) || 0,
      maxDiscount: raw.type === 'percent' && raw.maxDiscount ? Number(raw.maxDiscount) : null,
      startsAt: fromLocalInput(raw.startsAt),
      expiresAt: fromLocalInput(raw.expiresAt),
      maxUses: raw.maxUses ? Number(raw.maxUses) : null,
      maxUsesPerUser: Number(raw.maxUsesPerUser),
      isActive: raw.isActive,
    };

    this.saving.set(true);
    try {
      if (this.id) {
        await firstValueFrom(this.service.update(this.id, payload));
        showSuccess(`Cupón ${payload.code} actualizado.`);
      } else {
        await firstValueFrom(this.service.create(payload));
        showSuccess(`Cupón ${payload.code} creado.`);
      }
      await this.router.navigate(['/admin/coupons']);
    } catch (error) {
      showError(getErrorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }

  protected retry(): void {
    if (this.id) void this.load(this.id);
  }

  private async load(id: string): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const coupon = await firstValueFrom(this.service.getById(id));
      this.coupon.set(coupon);
      this.form.patchValue({
        code: coupon.code,
        description: coupon.description ?? '',
        type: coupon.type,
        value: coupon.value,
        minOrderAmount: coupon.minOrderAmount ?? 0,
        maxDiscount: coupon.maxDiscount,
        startsAt: toLocalInput(coupon.startsAt),
        expiresAt: toLocalInput(coupon.expiresAt),
        maxUses: coupon.maxUses,
        maxUsesPerUser: coupon.maxUsesPerUser ?? 1,
        isActive: coupon.isActive,
      });
    } catch (error) {
      this.loadError.set(getErrorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }
}
