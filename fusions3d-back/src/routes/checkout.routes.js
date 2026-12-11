const express = require('express');
const controller = require('../controllers/checkout.controller');
const { _auth } = require('../middlewares/auth.middleware');
const { _user } = require('../middlewares/user.middleware');
const { validate } = require('../middlewares/validation.middleware');
const { requireIdempotencyKey } = require('../middlewares/idempotency.middleware');
const { orderIdParamSchema, ordersListQuerySchema, checkoutBodySchema } = require('../schemas/checkout.schema');
const { couponPreviewSchema } = require('../schemas/coupon.schema');

const router = express.Router();

// Solo clientes: el admin no compra (consulta los pedidos desde /api/orders).
router.use(_auth, _user);

router.post('/', requireIdempotencyKey, validate(checkoutBodySchema), controller.checkout);
router.post('/coupon/preview', validate(couponPreviewSchema), controller.previewCoupon);
router.get('/orders', validate(ordersListQuerySchema, 'query'), controller.listOrders);
router.get('/orders/:id', validate(orderIdParamSchema, 'params'), controller.getOrder);
router.get('/orders/:id/invoice.pdf', validate(orderIdParamSchema, 'params'), controller.invoicePdf);
router.post('/orders/:id/cancel', validate(orderIdParamSchema, 'params'), controller.cancelOrder);

module.exports = router;
