const express = require('express');
const controller = require('../controllers/user.controller');
const { validate } = require('../middlewares/validation.middleware');
const { createUserSchema, updateUserSchema, updateUserRoleSchema, userSearchQuerySchema } = require('../schemas/user.schema');
const { idParamSchema } = require('../schemas/common.schema');
const { _auth } = require('../middlewares/auth.middleware');
const { _admin } = require('../middlewares/admin.middleware');

const router = express.Router();

router.use(_auth, _admin);

router.get('/', validate(userSearchQuerySchema, 'query'), controller.getAll);
router.get('/soft-deleted', controller.getSoftDeleted);
router.get('/active', controller.getActive);
router.get('/inactive', controller.getInactive);
router.post('/', validate(createUserSchema), controller.create);
router.get('/:id', validate(idParamSchema, 'params'), controller.getById);
router.patch('/:id', validate(idParamSchema, 'params'), validate(updateUserSchema), controller.update);
router.patch('/:id/role', validate(idParamSchema, 'params'), validate(updateUserRoleSchema), controller.updateRole);
router.patch('/:id/active', validate(idParamSchema, 'params'), controller.setActive);
router.patch('/:id/soft-delete', validate(idParamSchema, 'params'), controller.softDelete);
router.patch('/:id/restore', validate(idParamSchema, 'params'), controller.restore);

module.exports = router;