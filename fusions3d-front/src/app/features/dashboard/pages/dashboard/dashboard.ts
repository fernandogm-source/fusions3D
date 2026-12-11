import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import {
  ApexAxisChartSeries,
  ApexChart,
  ApexDataLabels,
  ApexFill,
  ApexGrid,
  ApexLegend,
  ApexPlotOptions,
  ApexStroke,
  ApexTooltip,
  ApexXAxis,
  ApexYAxis,
  ChartComponent,
} from 'ng-apexcharts';
import { catchError, EMPTY, finalize, map, merge, Subject, switchMap, tap } from 'rxjs';
import { AdminStats, StatsRange } from '../../../../core/models/admin-stats.model';
import { AdminStatsService } from '../../../../core/services/admin-stats.service';
import { AuthStore } from '../../../../core/store/auth.store';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { formatPrecio } from '../../../../shared/utils/format.util';
import { fulfillmentBadge, fulfillmentLabel } from '../../../../shared/utils/order-status.util';
import { KpiCard } from '../../components/kpi-card/kpi-card';

const COLORS = { brand: '#ff6a13', brandLight: '#ff9a5c', success: '#4ade80', warning: '#facc15', danger: '#f87171', muted: '#71717a', line: '#232328', ink: '#a1a1aa' };
const RANGE_STORAGE_KEY = 'fusions3d.dashboard.range';

interface CatalogCounter {
  label: string;
  link: string;
  total: number;
  active: number;
}

const monthFormatter = new Intl.DateTimeFormat('es-ES', { month: 'short', year: '2-digit' });
const dayFormatter = new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: 'short' });

/** Etiqueta del eje X a partir de la clave del servidor (`2026-03-05` o `2026-03`). */
function bucketLabel(key: string, unit: 'day' | 'month'): string {
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(year, month - 1, day ?? 1);
  return unit === 'month' ? monthFormatter.format(date) : dayFormatter.format(date);
}

/** Inicio del panel: ventas, pedidos, lo que falta por enviar, productos más vendidos y valoraciones. */
@Component({
  selector: 'app-dashboard',
  imports: [DatePipe, RouterLink, ErrorState, PageHeader, KpiCard, ChartComponent],
  templateUrl: './dashboard.html',
})
export class DashboardPage {
  private readonly auth = inject(AuthStore);
  private readonly service = inject(AdminStatsService);
  private readonly reload$ = new Subject<void>();

  protected readonly username = computed(() => this.auth.user()?.username ?? '');
  protected readonly ranges: { value: StatsRange; label: string }[] = [
    { value: '7d', label: '7 días' },
    { value: '30d', label: '30 días' },
    { value: '90d', label: '90 días' },
    { value: '12m', label: '12 meses' },
  ];
  protected readonly range = signal<StatsRange>(this.storedRange());
  protected readonly stats = signal<AdminStats | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly price = formatPrecio;
  protected readonly fulfillmentLabel = fulfillmentLabel;
  protected readonly fulfillmentBadge = fulfillmentBadge;
  protected readonly stars = (rating: number) => '★'.repeat(rating) + '☆'.repeat(5 - rating);

  // --- Gráfica de ventas ---
  protected readonly salesSeries = computed<ApexAxisChartSeries>(() => {
    const points = this.stats()?.sales.points ?? [];
    return [
      { name: 'Ingresos', type: 'area', data: points.map((point) => point.revenue) },
      { name: 'Pedidos pagados', type: 'line', data: points.map((point) => point.orders) },
    ];
  });
  protected readonly salesChart: ApexChart = {
    type: 'line',
    height: 300,
    toolbar: { show: false },
    zoom: { enabled: false },
    background: 'transparent',
    foreColor: COLORS.ink,
    fontFamily: 'inherit',
  };
  protected readonly salesXaxis = computed<ApexXAxis>(() => {
    const sales = this.stats()?.sales;
    return {
      categories: (sales?.points ?? []).map((point) => bucketLabel(point.key, sales!.unit)),
      tickAmount: 8,
      labels: { rotate: 0, hideOverlappingLabels: true },
      axisBorder: { color: COLORS.line },
      axisTicks: { color: COLORS.line },
    };
  });
  protected readonly salesYaxis: ApexYAxis[] = [
    { title: { text: 'Ingresos' }, labels: { formatter: (value) => formatPrecio(value ?? 0) } },
    { opposite: true, title: { text: 'Pedidos' }, labels: { formatter: (value) => String(Math.round(value ?? 0)) } },
  ];
  protected readonly salesStroke: ApexStroke = { curve: 'smooth', width: [2, 2] };
  protected readonly salesFill: ApexFill = { type: ['gradient', 'solid'], gradient: { opacityFrom: 0.35, opacityTo: 0.02 } };
  protected readonly salesColors = [COLORS.brand, COLORS.success];
  protected readonly grid: ApexGrid = { borderColor: COLORS.line, strokeDashArray: 4 };
  protected readonly noLabels: ApexDataLabels = { enabled: false };
  protected readonly tooltip: ApexTooltip = { theme: 'dark' };
  protected readonly legend: ApexLegend = { position: 'top', horizontalAlign: 'right', labels: { colors: COLORS.ink } };

  // --- Donut de estados de pedido ---
  protected readonly statusSeries = computed(() => {
    const payment = this.stats()?.ordersByStatus.payment;
    return payment ? [payment.paid, payment.pending, payment.cancelled] : [];
  });
  protected readonly statusTotal = computed(() => this.statusSeries().reduce((sum, value) => sum + value, 0));
  protected readonly statusLabels = ['Pagados', 'Pendientes', 'Cancelados'];
  protected readonly statusColors = [COLORS.success, COLORS.warning, COLORS.danger];
  protected readonly donutChart: ApexChart = { type: 'donut', height: 260, background: 'transparent', foreColor: COLORS.ink, fontFamily: 'inherit' };
  protected readonly donutPlot: ApexPlotOptions = {
    pie: { donut: { size: '68%', labels: { show: true, total: { show: true, label: 'Pedidos', color: COLORS.ink } } } },
  };
  protected readonly donutStroke: ApexStroke = { colors: ['#0f0f12'] };
  protected readonly donutLegend: ApexLegend = { position: 'bottom', labels: { colors: COLORS.ink } };

  protected readonly catalog = computed<CatalogCounter[]>(() => {
    const catalog = this.stats()?.catalog;
    if (!catalog) return [];
    return [
      { label: 'Impresiones', link: '/impresiones', ...catalog.prints },
      { label: 'Variantes', link: '/admin/print-variants', ...catalog.variants },
      { label: 'Categorías', link: '/admin/categories', ...catalog.categories },
      { label: 'Materiales', link: '/admin/materials', ...catalog.materials },
      { label: 'Usuarios', link: '/admin/users', ...catalog.users },
      { label: 'Roles', link: '/admin/roles', ...catalog.roles },
    ];
  });

  protected readonly topMaxRevenue = computed(() => Math.max(1, ...(this.stats()?.topVariants ?? []).map((variant) => variant.revenue)));
  protected readonly categoryMaxRevenue = computed(() => Math.max(1, ...(this.stats()?.topCategories ?? []).map((category) => category.revenue)));

  constructor() {
    merge(toObservable(this.range), this.reload$.pipe(map(() => this.range())))
      .pipe(
        switchMap((range) => {
          this.loading.set(true);
          this.error.set(null);
          return this.service.getDashboard(range).pipe(
            tap((stats) => this.stats.set(stats)),
            catchError((error) => {
              this.error.set(getErrorMessage(error));
              return EMPTY;
            }),
            finalize(() => this.loading.set(false)),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  protected setRange(range: StatsRange): void {
    this.range.set(range);
    try { localStorage.setItem(RANGE_STORAGE_KEY, range); } catch { /* almacenamiento no disponible */ }
  }

  protected retry(): void {
    this.reload$.next();
  }

  private storedRange(): StatsRange {
    try {
      const stored = localStorage.getItem(RANGE_STORAGE_KEY);
      return stored === '7d' || stored === '30d' || stored === '90d' || stored === '12m' ? stored : '30d';
    } catch {
      return '30d';
    }
  }
}
