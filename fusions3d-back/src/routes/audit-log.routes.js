const express = require('express');
const controller = require('../controllers/audit-log.controller');
const { validate } = require('../middlewares/validation.middleware');
const { idParamSchema } = require('../schemas/common.schema');
const { auditLogsQuerySchema } = require('../schemas/audit-log.schema');

const router = express.Router();

router.get('/', validate(auditLogsQuerySchema, 'query'), controller.getPage);
router.get('/:id', validate(idParamSchema, 'params'), controller.getById);

module.exports = router;
