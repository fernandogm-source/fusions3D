import { Component, computed, input } from '@angular/core';
import { Kpi } from '../../../../core/models/admin-stats.model';

/** Indicador del panel con su variación respecto al periodo anterior. */
@Component({
  selector: 'app-kpi-card',
  template: `
    <div class="card relative flex h-full flex-col gap-2 overflow-hidden p-5">
      <div class="absolute -right-8 -top-8 h-28 w-28 rounded-full blur-3xl" [class]="glow()" aria-hidden="true"></div>
      <p class="text-sm font-medium text-ink-muted">{{ label() }}</p>
      <p class="font-display text-3xl font-bold tabular-nums text-ink">{{ formatted() }}</p>
      @if (kpi().change !== null && showChange()) {
        <p class="text-xs font-medium" [class]="trendClass()">
          <span aria-hidden="true">{{ (kpi().change ?? 0) >= 0 ? '▲' : '▼' }}</span>
          {{ (kpi().change ?? 0) >= 0 ? '+' : '' }}{{ kpi().change }} % <span class="text-ink-faint">vs. periodo anterior</span>
        </p>
      } @else if (hint()) {
        <p class="text-xs text-ink-faint">{{ hint() }}</p>
      }
    </div>
  `,
})
export class KpiCard {
  readonly label = input.required<string>();
  readonly kpi = input.required<Kpi>();
  readonly format = input<'currency' | 'number'>('number');
  readonly tone = input<'brand' | 'success' | 'warning'>('brand');
  /** Si subir es malo (p. ej. descuentos), el color de la tendencia se invierte. */
  readonly inverse = input(false);
  readonly showChange = input(true);
  readonly hint = input<string | null>(null);

  private readonly currency = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
  private readonly number = new Intl.NumberFormat('es-ES');

  protected readonly formatted = computed(() =>
    this.format() === 'currency' ? this.currency.format(this.kpi().value) : this.number.format(this.kpi().value),
  );
  protected readonly glow = computed(() => ({ brand: 'bg-brand/15', success: 'bg-success/15', warning: 'bg-warning/15' })[this.tone()]);
  protected readonly trendClass = computed(() => {
    const up = (this.kpi().change ?? 0) >= 0;
    return up !== this.inverse() ? 'text-success' : 'text-danger';
  });
}
