const { z } = require('zod');
const { pageQuerySchema } = require('./catalog-page.schema');

const couponCodeSchema = z.string()
  .trim()
  .toUpperCase()
  .min(3, 'El código debe tener al menos 3 caracteres')
  .max(30, 'El código no puede superar los 30 caracteres')
  .regex(/^[A-Z0-9_-]+$/, 'El código solo puede contener letras, números, guiones y guiones bajos');

const nullableDate = z.coerce.date().nullable().optional();
const nullablePositive = (message) => z.number().positive(message).nullable().optional();

const couponFields = {
  code: couponCodeSchema,
  description: z.string().trim().max(200).optional(),
  type: z.enum(['percent', 'fixed']),
  value: z.number().positive('El valor debe ser mayor que 0'),
  minOrderAmount: z.number().min(0).optional(),
  maxDiscount: nullablePositive('El descuento máximo debe ser mayor que 0'),
  startsAt: nullableDate,
  expiresAt: nullableDate,
  maxUses: z.number().int().min(1).nullable().optional(),
  maxUsesPerUser: z.number().int().min(1).optional(),
  isActive: z.boolean().optional()
};

function refineCoupon(schema) {
  return schema
    .refine((body) => body.type !== 'percent' || body.value === undefined || body.value <= 100, {
      message: 'Un porcentaje no puede superar el 100 %',
      path: ['value']
    })
    .refine((body) => !body.startsAt || !body.expiresAt || body.startsAt < body.expiresAt, {
      message: 'La fecha de inicio debe ser anterior a la de caducidad',
      path: ['expiresAt']
    });
}

const createCouponSchema = refineCoupon(z.object(couponFields).strict());

const updateCouponSchema = refineCoupon(z.object(
  Object.fromEntries(Object.entries(couponFields).map(([key, schema]) => [key, schema.optional()]))
).strict()).refine((body) => Object.keys(body).length > 0, {
  message: 'Debes enviar al menos un campo para actualizar'
});

const couponPageQuerySchema = pageQuerySchema(['code', 'createdAt', 'expiresAt', 'usesCount'], {
  status: z.enum(['active', 'inactive', 'expired', 'scheduled']).optional()
});

const couponPreviewSchema = z.object({
  code: couponCodeSchema
}).strict();

module.exports = { couponCodeSchema, createCouponSchema, updateCouponSchema, couponPageQuerySchema, couponPreviewSchema };
