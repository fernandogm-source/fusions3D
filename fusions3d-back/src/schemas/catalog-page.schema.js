const { z } = require('zod');

const catalogPageQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  view: z.enum(['catalog', 'trash']).default('catalog'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10)
});

module.exports = { catalogPageQuerySchema };
