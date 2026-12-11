const { z } = require('zod');
const { objectId } = require('./common.schema');
const { AUDIT_ACTIONS, AUDIT_ENTITIES } = require('../models/audit-log.model');

const auditLogsQuerySchema = z.object({
  actorId: objectId('actorId').optional(),
  entity: z.enum(AUDIT_ENTITIES).optional(),
  entityId: objectId('entityId').optional(),
  action: z.enum(AUDIT_ACTIONS).optional(),
  search: z.string().trim().max(100).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20)
}).refine((query) => !query.from || !query.to || query.from < query.to, {
  message: 'La fecha "from" debe ser anterior a "to"',
  path: ['from']
});

module.exports = { auditLogsQuerySchema };
