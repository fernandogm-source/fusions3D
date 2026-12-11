import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Material } from '../../../../core/models/material.model';
import { AdminTableBase } from '../../../../shared/components/admin-list/admin-table-base';
import { SortHeader } from '../../../../shared/components/sort-header/sort-header';

@Component({ selector: 'app-material-table', imports: [RouterLink, SortHeader], templateUrl: './material-table.html' })
export class MaterialTable extends AdminTableBase<Material> {
  readonly materials = input.required<Material[]>();
  readonly rows = this.materials;
  readonly trashView = input(false);
  readonly toggleActive = output<Material>();
  readonly remove = output<Material>();
  readonly restore = output<Material>();
}
