const service = require('../services/audit-log.service');

class AuditLogController {
  async getPage(req, res, next) {
    try {
      const data = await service.getPage(req.query);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async getById(req, res, next) {
    try {
      const data = await service.getById(req.params.id);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new AuditLogController();
