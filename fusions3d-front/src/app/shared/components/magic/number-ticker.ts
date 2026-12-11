import { AfterViewInit, Component, ElementRef, OnDestroy, effect, inject, input, signal } from '@angular/core';

/** Number Ticker (port de Magic UI): anima un número hasta su valor cuando entra en pantalla. */
@Component({
  selector: 'app-number-ticker',
  host: { class: 'inline-block tabular-nums' },
  template: '{{ display() }}',
})
export class NumberTicker implements AfterViewInit, OnDestroy {
  readonly value = input.required<number>();
  readonly duration = input(1600);
  readonly decimalPlaces = input(0);

  protected readonly display = signal('0');

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private observer?: IntersectionObserver;
  private frame = 0;
  private visible = false;

  constructor() {
    effect(() => {
      const target = this.value();
      if (this.visible) this.animate(target);
    });
  }

  ngAfterViewInit(): void {
    if (typeof IntersectionObserver === 'undefined') {
      this.display.set(this.format(this.value()));
      return;
    }
    this.observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting && !this.visible) {
        this.visible = true;
        this.animate(this.value());
        this.observer?.disconnect();
      }
    });
    this.observer.observe(this.el.nativeElement);
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    cancelAnimationFrame(this.frame);
  }

  private animate(target: number): void {
    cancelAnimationFrame(this.frame);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this.display.set(this.format(target));
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min((now - start) / this.duration(), 1);
      const eased = 1 - Math.pow(1 - t, 4);
      this.display.set(this.format(target * eased));
      if (t < 1) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  private format(n: number): string {
    return new Intl.NumberFormat('es-ES', {
      minimumFractionDigits: this.decimalPlaces(),
      maximumFractionDigits: this.decimalPlaces(),
    }).format(n);
  }
}
