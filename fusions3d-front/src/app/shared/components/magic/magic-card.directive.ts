import { Directive, ElementRef, NgZone, OnDestroy, OnInit, inject, input } from '@angular/core';

/**
 * Magic Card (port de Magic UI): foco de luz que sigue al cursor e ilumina el borde.
 * Uso: <div class="card" appMagicCard>...</div>
 */
@Directive({
  selector: '[appMagicCard]',
  host: {
    class: 'magic-card',
    '[style.--spot-size.px]': 'gradientSize()',
    '[style.--spot-from]': 'gradientFrom()',
    '[style.--spot-to]': 'gradientTo()',
  },
})
export class MagicCard implements OnInit, OnDestroy {
  readonly gradientSize = input(240);
  readonly gradientFrom = input('#ff6a13');
  readonly gradientTo = input('#ffc48f');

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly zone = inject(NgZone);

  private readonly onMove = (event: PointerEvent) => {
    const host = this.el.nativeElement;
    const rect = host.getBoundingClientRect();
    host.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    host.style.setProperty('--my', `${event.clientY - rect.top}px`);
  };

  private readonly onLeave = () => {
    const host = this.el.nativeElement;
    host.style.setProperty('--mx', '-9999px');
    host.style.setProperty('--my', '-9999px');
  };

  ngOnInit(): void {
    this.onLeave();
    this.zone.runOutsideAngular(() => {
      this.el.nativeElement.addEventListener('pointermove', this.onMove, { passive: true });
      this.el.nativeElement.addEventListener('pointerleave', this.onLeave);
    });
  }

  ngOnDestroy(): void {
    this.el.nativeElement.removeEventListener('pointermove', this.onMove);
    this.el.nativeElement.removeEventListener('pointerleave', this.onLeave);
  }
}
