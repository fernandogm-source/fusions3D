const express = require('express');
const controller = require('../controllers/order.controller');
const { validate } = require('../middlewares/validation.middleware');
const { idParamSchema } = require('../schemas/common.schema');
const {
  adminOrdersQuerySchema,
  fulfillmentBodySchema,
  adminCancelBodySchema,
  orderNotesBodySchema
} = require('../schemas/checkout.schema');
const { _auth } = require('../middlewares/auth.middleware');
const { _admin } = require('../middlewares/admin.middleware');

const router = express.Router();

router.use(_auth, _admin);

router.get('/', validate(adminOrdersQuerySchema, 'query'), controller.listOrders);
router.get('/:id', validate(idParamSchema, 'params'), controller.getOrder);
router.get('/:id/invoice.pdf', validate(idParamSchema, 'params'), controller.invoicePdf);
router.patch('/:id/fulfillment', validate(idParamSchema, 'params'), validate(fulfillmentBodySchema), controller.advanceFulfillment);
router.patch('/:id/cancel', validate(idParamSchema, 'params'), validate(adminCancelBodySchema), controller.cancel);
router.patch('/:id/notes', validate(idParamSchema, 'params'), validate(orderNotesBodySchema), controller.updateNotes);

module.exports = router;
