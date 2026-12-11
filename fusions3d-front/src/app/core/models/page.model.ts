/** Página de resultados que devuelven los listados paginados del panel. */
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages?: number;
}

/** Elementos por página en los listados del panel. */
export const ADMIN_PAGE_LIMIT = 10;

export type SortDir = 'asc' | 'desc';

/** Filtros comunes de los listados paginados del panel (`GET /<recurso>/page`). */
export interface AdminPageQuery {
  search?: string;
  /** `catalog` muestra los no eliminados; `trash` los eliminados. */
  view: 'catalog' | 'trash';
  page: number;
  limit: number;
  sort?: string;
  dir?: SortDir;
  /** Filtros propios de cada recurso (p. ej. `categoryId`, `isActive`). */
  filters?: Readonly<Record<string, string | undefined>>;
}

/** Compatibilidad con el nombre anterior. */
export type CatalogPageQuery = AdminPageQuery;

/** Convierte la consulta a parámetros HTTP, omitiendo los vacíos. */
export function toPageParams(query: AdminPageQuery): Record<string, string | number> {
  const params: Record<string, string | number> = { view: query.view, page: query.page, limit: query.limit };
  if (query.search) params['search'] = query.search;
  if (query.sort) params['sort'] = query.sort;
  if (query.dir) params['dir'] = query.dir;
  for (const [key, value] of Object.entries(query.filters ?? {})) {
    if (value) params[key] = value;
  }
  return params;
}

export type BulkAction = 'activate' | 'deactivate' | 'soft-delete' | 'restore';

/** Resultado de una acción en bloque: los que se han aplicado y los que no, con el motivo. */
export interface BulkResult {
  action: BulkAction;
  succeeded: string[];
  failed: { id: string; code: string; message: string }[];
}
