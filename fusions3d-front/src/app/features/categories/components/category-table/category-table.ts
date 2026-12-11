import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Category, CategoryStatus } from '../../../../core/models/category.model';
import { AdminTableBase } from '../../../../shared/components/admin-list/admin-table-base';
import { SortHeader } from '../../../../shared/components/sort-header/sort-header';

const STATUS: Record<CategoryStatus, { label: string; badge: string }> = {
  published: { label: 'Publicado', badge: 'badge-success' },
  draft: { label: 'Borrador', badge: 'badge-warning' },
  archived: { label: 'Archivado', badge: 'badge-muted' },
  suspended: { label: 'Suspendido', badge: 'badge-danger' },
};

@Component({ selector: 'app-category-table', imports: [RouterLink, SortHeader], templateUrl: './category-table.html' })
export class CategoryTable extends AdminTableBase<Category> {
  readonly categories = input.required<Category[]>();
  readonly rows = this.categories;
  readonly trashView = input(false);
  readonly toggleActive = output<Category>();
  readonly remove = output<Category>();
  readonly restore = output<Category>();

  protected readonly status = STATUS;
}
