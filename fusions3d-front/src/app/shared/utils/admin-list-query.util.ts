import { Params } from '@angular/router';

/** Estado de un listado paginado del panel, guardado en la URL (`?search=&page=&trash=`). */
export interface AdminListQuery {
  search: string;
  page: number;
  trash: boolean;
}

export function parseAdminListQuery(params: Params): AdminListQuery {
  const search = firstValue(params['search']).trim();
  const page = Number(firstValue(params['page']));

  return {
    search,
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    trash: firstValue(params['trash']) === 'true',
  };
}

/** Convierte el estado a query params, omitiendo los valores por defecto. */
export function toAdminListParams(query: AdminListQuery): Params {
  return {
    search: query.search || null,
    page: query.page > 1 ? query.page : null,
    trash: query.trash ? 'true' : null,
  };
}

function firstValue(value: unknown): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === 'string' ? raw : '';
}
