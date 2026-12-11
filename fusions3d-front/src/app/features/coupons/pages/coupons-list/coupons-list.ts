import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom, Observable } from 'rxjs';
import { Coupon, COUPON_STATE } from '../../../../core/models/coupon.model';
import { AdminPageQuery, BulkAction } from '../../../../core/models/page.model';
import { CouponsService } from '../../../../core/services/coupons.service';
import { AdminPagedList } from '../../../../shared/components/admin-list/admin-paged-list';
import { BulkActionBar } from '../../../../shared/components/bulk-action-bar/bulk-action-bar';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { Pagination } from '../../../../shared/components/pagination/pagination';
import { SearchInput } from '../../../../shared/components/search-input/search-input';
import { TableSkeleton } from '../../../../shared/components/skeleton/table-skeleton/table-skeleton';
import { SortHeader } from '../../../../shared/components/sort-header/sort-header';
import { confirmAction, showError, showSuccess } from '../../../../shared/utils/alert.util';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { formatPrecio } from '../../../../shared/utils/format.util';

/** Cupones de descuento: estado, usos y descuento concedido; filtros por estado y acciones en bloque. */
@Component({
  selector: 'app-coupons-list',
  imports: [DatePipe, RouterLink, EmptyState, ErrorState, PageHeader, Pagination, SearchInput, TableSkeleton, SortHeader, BulkActionBar],
  templateUrl: './coupons-list.html',
})
export class CouponsListPage extends AdminPagedList<Coupon> {
  private readonly service = inject(CouponsService);

  protected readonly defaultSort = 'createdAt';
  protected override readonly defaultDir = 'desc';
  protected override readonly filterKeys = ['status'];
  protected readonly entityPlural = 'cupones';
  protected readonly states = COUPON_STATE;
  protected readonly price = formatPrecio;

  protected fetchPage(query: AdminPageQuery) { return this.service.getPage(query); }
  protected bulkRequest(ids: string[], action: BulkAction) { return this.service.bulk(ids, action); }
  protected labelOf(coupon: Coupon): string { return coupon.code; }

  protected valueLabel(coupon: Coupon): string {
    return coupon.type === 'percent'
      ? `${coupon.value} %${coupon.maxDiscount ? ` (máx. ${formatPrecio(coupon.maxDiscount)})` : ''}`
      : formatPrecio(coupon.value);
  }

  protected allSelected(): boolean {
    return this.items().length > 0 && this.items().every((coupon) => this.isSelected(coupon._id));
  }

  protected async remove(coupon: Coupon): Promise<void> {
    if (!(await confirmAction({ title: '¿Eliminar cupón?', text: `El cupón ${coupon.code} dejará de poder usarse.`, confirmText: 'Sí, eliminar' }))) return;
    await this.apply(this.service.softDelete(coupon._id), 'Cupón eliminado.');
  }

  protected toggle(coupon: Coupon): Promise<void> {
    return this.apply(this.service.toggleActive(coupon._id), coupon.isActive ? 'Cupón desactivado.' : 'Cupón activado.');
  }

  protected restore(coupon: Coupon): Promise<void> {
    return this.apply(this.service.restore(coupon._id), 'Cupón restaurado.');
  }

  protected async copy(code: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      showSuccess(`Código ${code} copiado.`);
    } catch {
      showError('No se ha podido copiar el código.');
    }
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
