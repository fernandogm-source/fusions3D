import { computed, Directive, input, output } from '@angular/core';
import { SortDir } from '../../../core/models/page.model';

/**
 * Entradas y salidas comunes de las tablas del panel: selección de filas y orden por columnas.
 * Las tablas la extienden y solo declaran sus columnas.
 */
@Directive()
export abstract class AdminTableBase<T extends { _id: string }> {
  abstract readonly rows: () => T[];

  readonly selectable = input(true);
  readonly selectedIds = input<ReadonlySet<string>>(new Set());
  readonly sort = input<string | null>(null);
  readonly dir = input<SortDir>('asc');
  readonly toggleSelect = output<string>();
  readonly toggleAll = output();
  readonly sortChange = output<string>();

  protected readonly allSelected = computed(() => {
    const rows = this.rows();
    return rows.length > 0 && rows.every((row) => this.selectedIds().has(row._id));
  });
  protected readonly someSelected = computed(() => !this.allSelected() && this.rows().some((row) => this.selectedIds().has(row._id)));

  protected isSelected(id: string): boolean {
    return this.selectedIds().has(id);
  }
}
