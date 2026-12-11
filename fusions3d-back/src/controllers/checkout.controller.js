const service = require('../services/checkout.service');
const paymentService = require('../services/payment.service');

class CheckoutController {
  async checkout(req, res, next) {
    try {
      const data = await service.checkout(req.user.id, req.idempotency);
      res.status(201).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async listOrders(req, res, next) {
    try {
      const data = await service.listOrders(req.user.id, req.query);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async getOrder(req, res, next) {
    try {
      const data = await service.getOrder(req.user.id, req.params.id);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async cancelOrder(req, res, next) {
    try {
      const data = await paymentService.cancel(req.user.id, req.params.id);
      res.status(200).json({ success: true, data, message: 'Pedido cancelado correctamente' });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new CheckoutController();
