import { Params } from '@angular/router';
import { SortDir } from '../../core/models/page.model';

/**
 * Estado de un listado paginado del panel, guardado en la URL
 * (`?search=&page=&trash=&sort=&dir=` y los filtros propios de cada listado).
 */
export interface AdminListQuery {
  search: string;
  page: number;
  trash: boolean;
  sort: string | null;
  dir: SortDir | null;
  filters: Readonly<Record<string, string | undefined>>;
}

export function parseAdminListQuery(params: Params, filterKeys: readonly string[] = []): AdminListQuery {
  const search = firstValue(params['search']).trim();
  const page = Number(firstValue(params['page']));
  const dir = firstValue(params['dir']);
  const filters: Record<string, string | undefined> = {};

  for (const key of filterKeys) {
    const value = firstValue(params[key]).trim();
    if (value) filters[key] = value;
  }

  return {
    search,
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    trash: firstValue(params['trash']) === 'true',
    sort: firstValue(params['sort']) || null,
    dir: dir === 'asc' || dir === 'desc' ? dir : null,
    filters,
  };
}

/** Convierte el estado a query params, omitiendo los valores por defecto. */
export function toAdminListParams(query: AdminListQuery, filterKeys: readonly string[] = []): Params {
  const params: Params = {
    search: query.search || null,
    page: query.page > 1 ? query.page : null,
    trash: query.trash ? 'true' : null,
    sort: query.sort || null,
    dir: query.dir || null,
  };

  for (const key of filterKeys) {
    params[key] = query.filters[key] || null;
  }

  return params;
}

function firstValue(value: unknown): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === 'string' ? raw : '';
}
