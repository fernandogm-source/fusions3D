const { z } = require('zod');
const { objectId } = require('./common.schema');
const { couponCodeSchema } = require('./coupon.schema');
const { FULFILLMENT_STATUSES } = require('../models/order.model');

const orderIdParamSchema = z.object({
  id: objectId('id')
});

const ordersListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10)
});

/** Cuerpo opcional del checkout: cupón (uno por pedido) y dirección del perfil a usar. */
const checkoutBodySchema = z.object({
  couponCode: z.union([couponCodeSchema, z.literal('').transform(() => undefined)]).optional(),
  addressId: objectId('addressId').optional()
}).strict();

const amountQuery = z.coerce.number().min(0).max(1000000);

/** Listado de pedidos del panel. Sin `userId` devuelve los pedidos de todos los usuarios. */
const adminOrdersQuerySchema = z.object({
  userId: objectId('userId').optional(),
  search: z.string().trim().max(100).optional(),
  code: z.string().trim().max(50).optional(),
  status: z.enum(['pending', 'paid', 'cancelled']).optional(),
  fulfillmentStatus: z.enum(FULFILLMENT_STATUSES).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  minAmount: amountQuery.optional(),
  maxAmount: amountQuery.optional(),
  sort: z.enum(['createdAt', 'amount', 'code']).default('createdAt'),
  dir: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10)
}).refine((query) => !query.from || !query.to || query.from < query.to, {
  message: 'La fecha "from" debe ser anterior a "to"',
  path: ['from']
}).refine((query) => query.minAmount === undefined || query.maxAmount === undefined || query.minAmount <= query.maxAmount, {
  message: 'minAmount no puede ser mayor que maxAmount',
  path: ['minAmount']
});

const fulfillmentBodySchema = z.object({
  status: z.enum(FULFILLMENT_STATUSES.slice(1)),
  trackingNumber: z.string().trim().max(100).optional(),
  carrier: z.string().trim().max(100).optional(),
  note: z.string().trim().max(500).optional()
}).strict();

const adminCancelBodySchema = z.object({
  note: z.string().trim().max(500).optional()
}).strict();

const orderNotesBodySchema = z.object({
  adminNotes: z.string().trim().max(2000)
}).strict();

module.exports = {
  orderIdParamSchema,
  ordersListQuerySchema,
  checkoutBodySchema,
  adminOrdersQuerySchema,
  fulfillmentBodySchema,
  adminCancelBodySchema,
  orderNotesBodySchema
};
