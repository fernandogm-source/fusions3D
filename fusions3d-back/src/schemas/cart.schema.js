const { z } = require('zod');
const { objectId } = require('./common.schema');

const addCartItemSchema = z.object({
  variantId: objectId('variantId')
});

const variantIdParamSchema = z.object({
  variantId: objectId('variantId')
});

const updateCartItemSchema = z.object({
  action: z.enum(['increment', 'decrement'], 'La acción debe ser increment o decrement')
});

module.exports = { addCartItemSchema, variantIdParamSchema, updateCartItemSchema };
