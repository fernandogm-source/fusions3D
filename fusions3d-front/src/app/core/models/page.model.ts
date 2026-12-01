/** Página de resultados que devuelven los listados paginados del panel. */
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

/** Elementos por página en los listados del panel de impresiones y variantes. */
export const ADMIN_PAGE_LIMIT = 10;

/** Filtros del listado paginado de impresiones y variantes. */
export interface CatalogPageQuery {
  search?: string;
  /** `catalog` muestra las no eliminadas; `trash` las eliminadas. */
  view: 'catalog' | 'trash';
  page: number;
  limit: number;
}
