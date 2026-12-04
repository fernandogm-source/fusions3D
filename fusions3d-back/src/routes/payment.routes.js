const express = require('express');
const controller = require('../controllers/payment.controller');
const { _auth } = require('../middlewares/auth.middleware');
const { _user } = require('../middlewares/user.middleware');
const { validate } = require('../middlewares/validation.middleware');
const { orderIdParamSchema } = require('../schemas/checkout.schema');

const router = express.Router();

router.use(_auth, _user);

router.post('/:id/intent', validate(orderIdParamSchema, 'params'), controller.createIntent);
router.post('/:id/confirm', validate(orderIdParamSchema, 'params'), controller.confirm);

module.exports = router;
