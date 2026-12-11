import { Component, computed, input } from '@angular/core';

/** Shine Border (port de Magic UI): borde con un brillo animado. El padre debe ser `relative`. */
@Component({
  selector: 'app-shine-border',
  host: {
    class: 'shine-border pointer-events-none absolute inset-0 size-full rounded-[inherit] motion-safe:animate-shine',
    'aria-hidden': 'true',
    '[style.--duration]': "duration() + 's'",
    '[style.padding.px]': 'borderWidth()',
    '[style.background-image]': 'gradient()',
  },
  template: '',
})
export class ShineBorder {
  readonly borderWidth = input(1);
  readonly duration = input(14);
  readonly shineColor = input<string[]>(['#ff6a13', '#ffc48f', '#ff3d00']);

  protected readonly gradient = computed(
    () => `radial-gradient(transparent, transparent, ${this.shineColor().join(',')}, transparent, transparent)`,
  );
}
