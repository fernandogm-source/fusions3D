const service = require('../services/payment.service');

class PaymentController {
  async createIntent(req, res, next) {
    try {
      const data = await service.createIntent(req.user.id, req.params.id);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async confirm(req, res, next) {
    try {
      const data = await service.confirm(req.user.id, req.params.id);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new PaymentController();
