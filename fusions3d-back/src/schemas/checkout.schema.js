const { z } = require('zod');
const { objectId } = require('./common.schema');

const orderIdParamSchema = z.object({
  id: objectId('id')
});

const ordersListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10)
});

module.exports = { orderIdParamSchema, ordersListQuerySchema };
