const repository = require('../repositories/audit-log.repository');
const { AppError } = require('../utils/app.error');
const { escapeRegex } = require('../utils/search.util');

class AuditLogService {
  async getPage({ actorId, entity, entityId, action, search, from, to, page, limit }) {
    const filter = {};

    if (actorId) filter.actorId = actorId;
    if (entity) filter.entity = entity;
    if (entityId) filter.entityId = entityId;
    if (action) filter.action = action;

    if (search) {
      const pattern = { $regex: escapeRegex(search), $options: 'i' };
      filter.$or = [{ entityLabel: pattern }, { actorEmail: pattern }];
    }

    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = from;
      if (to) filter.createdAt.$lt = to;
    }

    const [items, total] = await Promise.all([
      repository.findPage(filter, { skip: (page - 1) * limit, limit }),
      repository.countPage(filter)
    ]);

    return { items, total, page, limit };
  }

  async getById(id) {
    const log = await repository.findById(id);

    if (!log) {
      throw new AppError('Registro de auditoría no encontrado', 404, 'AUDIT_LOG_NOT_FOUND');
    }

    return log;
  }
}

module.exports = new AuditLogService();
