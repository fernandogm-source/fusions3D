import { Component, input, output } from '@angular/core';
import { BulkAction } from '../../../core/models/page.model';

/** Barra fija que aparece al seleccionar filas: muestra cuántas hay y las acciones en bloque disponibles. */
@Component({
  selector: 'app-bulk-action-bar',
  template: `
    @if (count() > 0) {
      <div
        role="toolbar"
        aria-label="Acciones en bloque"
        class="fixed inset-x-4 bottom-4 z-30 mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-line-strong bg-elevated/95 px-5 py-3 shadow-[var(--shadow-pop)] backdrop-blur lg:left-72"
      >
        <p class="text-sm text-ink" aria-live="polite">
          <span class="font-semibold">{{ count() }}</span> seleccionado{{ count() === 1 ? '' : 's' }}
        </p>
        <div class="flex flex-wrap items-center gap-2">
          @if (trashView()) {
            <button type="button" class="btn btn-action btn-action-activate" [disabled]="busy()" (click)="action.emit('restore')">Restaurar</button>
          } @else {
            <button type="button" class="btn btn-action btn-action-activate" [disabled]="busy()" (click)="action.emit('activate')">Activar</button>
            <button type="button" class="btn btn-action btn-action-deactivate" [disabled]="busy()" (click)="action.emit('deactivate')">Desactivar</button>
            <button type="button" class="btn btn-action btn-action-delete" [disabled]="busy()" (click)="action.emit('soft-delete')">Eliminar</button>
          }
          <button type="button" class="btn btn-ghost !px-3 !py-1.5 text-xs" [disabled]="busy()" (click)="clear.emit()">Cancelar</button>
        </div>
      </div>
    }
  `,
})
export class BulkActionBar {
  readonly count = input.required<number>();
  readonly trashView = input(false);
  readonly busy = input(false);
  readonly action = output<BulkAction>();
  readonly clear = output();
}
