const express = require('express');
const controller = require('../controllers/order.controller');
const { validate } = require('../middlewares/validation.middleware');
const { idParamSchema } = require('../schemas/common.schema');
const { adminOrdersQuerySchema } = require('../schemas/checkout.schema');
const { _auth } = require('../middlewares/auth.middleware');
const { _admin } = require('../middlewares/admin.middleware');

const router = express.Router();

router.use(_auth, _admin);

router.get('/', validate(adminOrdersQuerySchema, 'query'), controller.listOrders);
router.get('/:id', validate(idParamSchema, 'params'), controller.getOrder);

module.exports = router;
