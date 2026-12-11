import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom, Observable } from 'rxjs';
import { AdminPageQuery, BulkAction } from '../../../../core/models/page.model';
import { PrintVariant } from '../../../../core/models/print-variant.model';
import { PrintVariantsService } from '../../../../core/services/print-variants.service';
import { MaterialsStore } from '../../../../core/store/materials.store';
import { AdminPagedList } from '../../../../shared/components/admin-list/admin-paged-list';
import { BulkActionBar } from '../../../../shared/components/bulk-action-bar/bulk-action-bar';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { Pagination } from '../../../../shared/components/pagination/pagination';
import { SearchInput } from '../../../../shared/components/search-input/search-input';
import { TableSkeleton } from '../../../../shared/components/skeleton/table-skeleton/table-skeleton';
import { confirmAction, showError, showSuccess } from '../../../../shared/utils/alert.util';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { PrintVariantTable } from '../../components/print-variant-table/print-variant-table';

/** Variantes en el panel: búsqueda por impresión, filtros por material, precio y estado, orden y acciones en bloque. */
@Component({
  selector: 'app-print-variants-list',
  imports: [RouterLink, PrintVariantTable, EmptyState, ErrorState, PageHeader, Pagination, SearchInput, TableSkeleton, BulkActionBar],
  templateUrl: './print-variants-list.html',
})
export class PrintVariantsListPage extends AdminPagedList<PrintVariant> {
  private readonly service = inject(PrintVariantsService);
  protected readonly materials = inject(MaterialsStore);

  protected readonly defaultSort = 'sku';
  protected override readonly filterKeys = ['materialId', 'minPrice', 'maxPrice', 'isActive'];
  protected readonly entityPlural = 'variantes';

  constructor() {
    super();
    void this.materials.loadAll();
  }

  protected fetchPage(query: AdminPageQuery) { return this.service.getPage(query); }
  protected bulkRequest(ids: string[], action: BulkAction) { return this.service.bulk(ids, action); }
  protected labelOf(variant: PrintVariant): string { return variant.sku; }

  /** Los importes se validan antes de ir a la URL: un valor no numérico se descarta. */
  protected setPrice(key: 'minPrice' | 'maxPrice', value: string): void {
    const number = Number(value.replace(',', '.'));
    this.setFilter(key, value.trim() && Number.isFinite(number) && number >= 0 ? String(number) : '');
  }

  protected async remove(variant: PrintVariant): Promise<void> {
    if (!(await confirmAction({ title: '¿Eliminar variante?', text: `La variante ${variant.sku} se moverá a la papelera.`, confirmText: 'Sí, eliminar' }))) return;
    await this.apply(this.service.softDelete(variant._id), 'Variante eliminada.');
  }

  protected toggle(variant: PrintVariant): Promise<void> {
    return this.apply(this.service.toggleActive(variant._id), 'Estado de la variante actualizado.');
  }

  protected restore(variant: PrintVariant): Promise<void> {
    return this.apply(this.service.restore(variant._id), 'Variante restaurada.');
  }

  private async apply(request: Observable<unknown>, message: string): Promise<void> {
    try {
      await firstValueFrom(request);
      showSuccess(message);
      this.reload();
    } catch (error) {
      showError(getErrorMessage(error));
    }
  }
}
