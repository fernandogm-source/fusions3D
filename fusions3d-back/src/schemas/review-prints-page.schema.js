const { z } = require('zod');

const reviewPrintsPageQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  sort: z.enum(['name', 'rating_desc', 'rating_asc', 'reviews_desc', 'reviews_asc']).default('name'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10)
});

module.exports = { reviewPrintsPageQuerySchema };
