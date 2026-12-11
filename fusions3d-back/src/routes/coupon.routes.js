const express = require('express');
const controller = require('../controllers/coupon.controller');
const { validate } = require('../middlewares/validation.middleware');
const { idParamSchema } = require('../schemas/common.schema');
const { bulkActionSchema } = require('../schemas/catalog-page.schema');
const { createCouponSchema, updateCouponSchema, couponPageQuerySchema } = require('../schemas/coupon.schema');

const router = express.Router();

router.get('/', validate(couponPageQuerySchema, 'query'), controller.getPage);
router.get('/page', validate(couponPageQuerySchema, 'query'), controller.getPage);
router.patch('/bulk', validate(bulkActionSchema), controller.bulk);
router.post('/', validate(createCouponSchema), controller.create);
router.get('/:id', validate(idParamSchema, 'params'), controller.getById);
router.patch('/:id', validate(idParamSchema, 'params'), validate(updateCouponSchema), controller.update);
router.patch('/:id/active', validate(idParamSchema, 'params'), controller.setActive);
router.patch('/:id/soft-delete', validate(idParamSchema, 'params'), controller.softDelete);
router.patch('/:id/restore', validate(idParamSchema, 'params'), controller.restore);

module.exports = router;
