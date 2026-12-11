import { Component, computed, input, output } from '@angular/core';
import { SortDir } from '../../../core/models/page.model';

/**
 * Cabecera de columna ordenable. Se usa sobre un `<th>`:
 * `<th appSortHeader="name" [activeSort]="sort()" [activeDir]="dir()" (sortChange)="onSort($event)">Nombre</th>`
 */
@Component({
  selector: 'th[appSortHeader]',
  host: { '[attr.aria-sort]': 'ariaSort()' },
  template: `
    <button
      type="button"
      class="-mx-1 inline-flex items-center gap-1 rounded px-1 uppercase tracking-[inherit] transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
      [class.text-ink]="active()"
      (click)="sortChange.emit(field())"
    >
      <ng-content />
      <svg class="h-3 w-3 shrink-0" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true" [class.opacity-30]="!active()">
        @if (!active() || activeDir() === 'asc') { <path d="M6 2l3.5 4h-7z" /> }
        @if (!active() || activeDir() === 'desc') { <path d="M6 10L2.5 6h7z" /> }
      </svg>
    </button>
  `,
})
export class SortHeader {
  readonly field = input.required<string>({ alias: 'appSortHeader' });
  readonly activeSort = input<string | null>(null);
  readonly activeDir = input<SortDir>('asc');
  readonly sortChange = output<string>();

  protected readonly active = computed(() => this.activeSort() === this.field());
  protected readonly ariaSort = computed(() =>
    this.active() ? (this.activeDir() === 'asc' ? 'ascending' : 'descending') : 'none',
  );
}
