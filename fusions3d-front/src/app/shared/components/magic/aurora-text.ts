import { Component, computed, input } from '@angular/core';

/** Aurora Text (port de Magic UI): texto con un degradado animado tipo aurora. */
@Component({
  selector: 'app-aurora-text',
  host: { class: 'relative inline-block' },
  template: `
    <span class="sr-only">{{ text() }}</span>
    <span
      aria-hidden="true"
      class="relative animate-aurora bg-size-[200%_auto] bg-clip-text text-transparent"
      [style.background-image]="gradient()"
      [style.animation-duration]="10 / speed() + 's'"
      >{{ text() }}</span
    >
  `,
})
export class AuroraText {
  readonly text = input.required<string>();
  readonly speed = input(1);
  readonly colors = input(['#ff6a13', '#ffb36b', '#ff3d00', '#ffd9b8']);

  protected readonly gradient = computed(
    () => `linear-gradient(135deg, ${this.colors().join(', ')}, ${this.colors()[0]})`,
  );
}
