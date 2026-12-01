const express = require('express');
const controller = require('../controllers/checkout.controller');
const { _auth } = require('../middlewares/auth.middleware');
const { validate } = require('../middlewares/validation.middleware');
const { requireIdempotencyKey } = require('../middlewares/idempotency.middleware');
const { orderIdParamSchema, ordersListQuerySchema } = require('../schemas/checkout.schema');

const router = express.Router();

router.use(_auth);

router.post('/', requireIdempotencyKey, controller.checkout);
router.get('/orders', validate(ordersListQuerySchema, 'query'), controller.listOrders);
router.get('/orders/:id', validate(orderIdParamSchema, 'params'), controller.getOrder);

module.exports = router;
