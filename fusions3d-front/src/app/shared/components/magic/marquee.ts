import { Component, TemplateRef, computed, contentChild, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';

/**
 * Marquee (port de Magic UI): desplazamiento infinito de contenido.
 * Uso: <app-marquee><ng-template> ...contenido... </ng-template></app-marquee>
 */
@Component({
  selector: 'app-marquee',
  imports: [NgTemplateOutlet],
  host: {
    class: 'group flex gap-(--gap) overflow-hidden p-2 [--gap:1rem]',
    '[class.flex-row]': '!vertical()',
    '[class.flex-col]': 'vertical()',
    '[class.marquee-pause]': 'pauseOnHover()',
    '[style.--duration]': "duration() + 's'",
  },
  template: `
    @for (i of copies(); track i) {
      <div
        class="marquee-track flex shrink-0 justify-around gap-(--gap) motion-reduce:animate-none"
        [class.animate-marquee]="!vertical()"
        [class.flex-row]="!vertical()"
        [class.animate-marquee-vertical]="vertical()"
        [class.flex-col]="vertical()"
        [style.animation-direction]="reverse() ? 'reverse' : 'normal'"
        [attr.aria-hidden]="i > 0 ? 'true' : null"
      >
        <ng-container [ngTemplateOutlet]="tpl() ?? null" />
      </div>
    }
  `,
})
export class Marquee {
  readonly reverse = input(false);
  readonly pauseOnHover = input(false);
  readonly vertical = input(false);
  readonly repeat = input(4);
  readonly duration = input(40);

  protected readonly tpl = contentChild(TemplateRef);
  protected readonly copies = computed(() => Array.from({ length: this.repeat() }, (_, i) => i));
}
