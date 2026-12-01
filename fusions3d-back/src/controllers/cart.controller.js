const service = require('../services/cart.service');

class CartController {
  async getCart(req, res, next) {
    try {
      const data = await service.getCart(req.user.id);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async addItem(req, res, next) {
    try {
      const data = await service.addItem(req.user.id, req.body.variantId, req.idempotency);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async updateItem(req, res, next) {
    try {
      const data = await service.changeQuantity(req.user.id, req.params.variantId, req.body.action, req.idempotency);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async clearCart(req, res, next) {
    try {
      const data = await service.clear(req.user.id, req.idempotency);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async removeItem(req, res, next) {
    try {
      const data = await service.removeItem(req.user.id, req.params.variantId, req.idempotency);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new CartController();
