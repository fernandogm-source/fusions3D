const { z } = require('zod');
const { objectId } = require('./common.schema');

const orderIdParamSchema = z.object({
  id: objectId('id')
});

const ordersListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10)
});

const adminOrdersQuerySchema = z.object({
  userId: objectId('userId'),
  code: z.string().trim().max(50).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10)
}).refine((query) => !query.from || !query.to || query.from < query.to, {
  message: 'La fecha "from" debe ser anterior a "to"',
  path: ['from']
});

module.exports = { orderIdParamSchema, ordersListQuerySchema, adminOrdersQuerySchema };
