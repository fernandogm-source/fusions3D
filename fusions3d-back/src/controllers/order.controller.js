const service = require('../services/order.service');
const invoicePdfService = require('../services/invoice-pdf.service');

function sendPdf(res, { buffer, filename }) {
  res.status(200)
    .set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length,
      'Cache-Control': 'private, no-store'
    })
    .send(buffer);
}

class OrderController {
  async listOrders(req, res, next) {
    try {
      const data = await service.list(req.query);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async getOrder(req, res, next) {
    try {
      const data = await service.getById(req.params.id);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async advanceFulfillment(req, res, next) {
    try {
      const data = await service.advanceFulfillment(req.params.id, req.body, req.user.id);
      res.status(200).json({ success: true, data, message: 'Estado de envío actualizado' });
    } catch (error) {
      next(error);
    }
  }

  async cancel(req, res, next) {
    try {
      const data = await service.cancel(req.params.id, req.body, req.user.id);
      res.status(200).json({ success: true, data, message: 'Pedido cancelado correctamente' });
    } catch (error) {
      next(error);
    }
  }

  async updateNotes(req, res, next) {
    try {
      const data = await service.updateNotes(req.params.id, req.body);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async invoicePdf(req, res, next) {
    try {
      const order = await service.findOrFail(req.params.id);
      sendPdf(res, await invoicePdfService.build(order));
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new OrderController();
module.exports.sendPdf = sendPdf;
