import { Component, input, output } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { PrintVariant, VariantReference } from '../../../../core/models/print-variant.model';
import { AdminTableBase } from '../../../../shared/components/admin-list/admin-table-base';
import { SortHeader } from '../../../../shared/components/sort-header/sort-header';

@Component({ selector: 'app-print-variant-table', imports: [RouterLink, CurrencyPipe, SortHeader], templateUrl: './print-variant-table.html' })
export class PrintVariantTable extends AdminTableBase<PrintVariant> {
  readonly variants = input.required<PrintVariant[]>();
  readonly rows = this.variants;
  readonly trashView = input(false);
  readonly toggleActive = output<PrintVariant>(); readonly remove = output<PrintVariant>(); readonly restore = output<PrintVariant>();
  protected label(value: string | VariantReference | null): string {
    if (!value) return 'Referencia no disponible';
    return typeof value === 'string' ? value : value.name;
  }
}
