const AuditLog = require('../models/audit-log.model');

class AuditLogRepository {
  async countPage(filter) {
    return AuditLog.countDocuments(filter);
  }

  async findPage(filter, { skip, limit }) {
    return AuditLog.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean();
  }

  async findById(id) {
    return AuditLog.findById(id).lean();
  }
}

module.exports = new AuditLogRepository();
