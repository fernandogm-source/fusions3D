const express = require('express');
const controller = require('../controllers/cart.controller');
const { _auth } = require('../middlewares/auth.middleware');
const { validate } = require('../middlewares/validation.middleware');
const { requireIdempotencyKey } = require('../middlewares/idempotency.middleware');
const { addCartItemSchema, variantIdParamSchema, updateCartItemSchema } = require('../schemas/cart.schema');

const router = express.Router();

router.use(_auth);

router.get('/', controller.getCart);
router.delete('/', requireIdempotencyKey, controller.clearCart);
router.post('/items', requireIdempotencyKey, validate(addCartItemSchema), controller.addItem);
router.patch('/items/:variantId', requireIdempotencyKey, validate(variantIdParamSchema, 'params'), validate(updateCartItemSchema), controller.updateItem);
router.delete('/items/:variantId', requireIdempotencyKey, validate(variantIdParamSchema, 'params'), controller.removeItem);

module.exports = router;
