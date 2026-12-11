import { Component, input } from '@angular/core';

/** Animated Gradient Text (port de Magic UI): texto con un degradado que se desplaza. */
@Component({
  selector: 'app-animated-gradient-text',
  host: {
    class:
      'inline animate-gradient bg-linear-to-r from-(--color-from) via-(--color-to) to-(--color-from) bg-size-[var(--bg-size)_100%] bg-clip-text text-transparent',
    '[style.--bg-size]': "speed() * 300 + '%'",
    '[style.--color-from]': 'colorFrom()',
    '[style.--color-to]': 'colorTo()',
  },
  template: '<ng-content />',
})
export class AnimatedGradientText {
  readonly speed = input(1);
  readonly colorFrom = input('#ff6a13');
  readonly colorTo = input('#ffd2a8');
}
