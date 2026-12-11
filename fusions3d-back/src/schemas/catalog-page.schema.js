const { z } = require('zod');
const { objectId } = require('./common.schema');

/**
 * Esquema de los listados paginados del panel (`GET /<recurso>/page`).
 * `sorts` son los campos por los que se puede ordenar; el primero es el orden por defecto.
 * `extra` añade los filtros propios de cada recurso.
 */
function pageQuerySchema(sorts, extra = {}) {
  return z.object({
    search: z.string().trim().max(100).optional(),
    view: z.enum(['catalog', 'trash']).default('catalog'),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
    sort: z.enum(sorts).default(sorts[0]),
    dir: z.enum(['asc', 'desc']).default('asc'),
    ...extra
  });
}

const booleanQuery = z.enum(['true', 'false']).transform((value) => value === 'true');
const statusQuery = z.enum(['published', 'draft', 'archived', 'suspended']);
const priceQuery = z.coerce.number().min(0).max(100000);

/** Compatibilidad: listado de impresiones (antes `catalogPageQuerySchema`). */
const catalogPageQuerySchema = pageQuerySchema(['name', 'createdAt', 'status'], {
  categoryId: objectId('categoryId').optional(),
  status: statusQuery.optional(),
  isActive: booleanQuery.optional()
});

const printPageQuerySchema = catalogPageQuerySchema;

const variantPageQuerySchema = pageQuerySchema(['sku', 'salePrice', 'createdAt', 'ratingAverage'], {
  materialId: objectId('materialId').optional(),
  printId: objectId('printId').optional(),
  minPrice: priceQuery.optional(),
  maxPrice: priceQuery.optional(),
  isActive: booleanQuery.optional()
}).refine((query) => query.minPrice === undefined || query.maxPrice === undefined || query.minPrice <= query.maxPrice, {
  message: 'minPrice no puede ser mayor que maxPrice',
  path: ['minPrice']
});

const categoryPageQuerySchema = pageQuerySchema(['name', 'status'], {
  status: statusQuery.optional(),
  isActive: booleanQuery.optional()
});

const materialPageQuerySchema = pageQuerySchema(['name'], {
  isActive: booleanQuery.optional()
});

const rolePageQuerySchema = pageQuerySchema(['name'], {
  isActive: booleanQuery.optional()
});

const userPageQuerySchema = pageQuerySchema(['email', 'username', 'createdAt'], {
  roleId: objectId('roleId').optional(),
  isActive: booleanQuery.optional()
});

const BULK_ACTIONS = ['activate', 'deactivate', 'soft-delete', 'restore'];

const bulkActionSchema = z.object({
  ids: z.array(objectId('id')).min(1, 'Selecciona al menos un elemento').max(100, 'Máximo 100 elementos por acción')
    .transform((ids) => [...new Set(ids)]),
  action: z.enum(BULK_ACTIONS)
}).strict();

module.exports = {
  pageQuerySchema,
  catalogPageQuerySchema,
  printPageQuerySchema,
  variantPageQuerySchema,
  categoryPageQuerySchema,
  materialPageQuerySchema,
  rolePageQuerySchema,
  userPageQuerySchema,
  bulkActionSchema,
  BULK_ACTIONS
};
