import { Component, computed, input } from '@angular/core';

/**
 * Border Beam (port de Magic UI): un haz de luz que recorre el borde del contenedor.
 * El contenedor padre debe ser `relative` y tener `border-radius`.
 */
@Component({
  selector: 'app-border-beam',
  host: {
    class: 'border-beam pointer-events-none absolute inset-0 rounded-[inherit] motion-reduce:hidden',
    'aria-hidden': 'true',
    '[style.--beam-width.px]': 'borderWidth()',
  },
  template: `
    <div
      class="absolute aspect-square animate-border-beam bg-linear-to-l from-(--color-from) via-(--color-to) to-transparent"
      [style.width.px]="size()"
      [style.offset-path]="offsetPath()"
      [style.--color-from]="colorFrom()"
      [style.--color-to]="colorTo()"
      [style.--duration]="duration() + 's'"
      [style.animation-delay]="-delay() + 's'"
      [style.animation-direction]="reverse() ? 'reverse' : 'normal'"
    ></div>
  `,
})
export class BorderBeam {
  readonly size = input(80);
  readonly duration = input(8);
  readonly delay = input(0);
  readonly borderWidth = input(1);
  readonly colorFrom = input('#ff6a13');
  readonly colorTo = input('#ffc48f');
  readonly reverse = input(false);

  protected readonly offsetPath = computed(() => `rect(0 auto auto 0 round ${this.size()}px)`);
}
