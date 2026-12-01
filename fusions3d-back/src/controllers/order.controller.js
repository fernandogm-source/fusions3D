const service = require('../services/checkout.service');

class OrderController {
  async listOrders(req, res, next) {
    try {
      const data = await service.listOrdersForAdmin(req.query);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async getOrder(req, res, next) {
    try {
      const data = await service.getOrderForAdmin(req.params.id);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new OrderController();
