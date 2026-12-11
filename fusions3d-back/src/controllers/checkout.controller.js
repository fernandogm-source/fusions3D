const service = require('../services/checkout.service');
const paymentService = require('../services/payment.service');
const invoicePdfService = require('../services/invoice-pdf.service');
const { sendPdf } = require('./order.controller');
const repository = require('../repositories/checkout.repository');
const { AppError } = require('../utils/app.error');

class CheckoutController {
  async checkout(req, res, next) {
    try {
      const data = await service.checkout(req.user.id, req.idempotency, req.body);
      res.status(201).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async previewCoupon(req, res, next) {
    try {
      const data = await service.previewCoupon(req.user.id, req.body.code);
      res.status(200).json({ success: true, data });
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

  /** Factura en PDF de un pedido del propio usuario. */
  async invoicePdf(req, res, next) {
    try {
      const order = await repository.findOrderByIdForUser(req.params.id, req.user.id);
      if (!order) {
        throw new AppError('Pedido no encontrado', 404, 'ORDER_NOT_FOUND');
      }
      sendPdf(res, await invoicePdfService.build(order));
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new CheckoutController();
