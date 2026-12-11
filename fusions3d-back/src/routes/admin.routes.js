const express = require('express');
const { z } = require('zod');
const statsService = require('../services/stats.service');
const { validate } = require('../middlewares/validation.middleware');

const router = express.Router();

const statsQuerySchema = z.object({
  range: z.enum(Object.keys(statsService.RANGES)).default('30d')
});

/** Métricas del panel de inicio. */
router.get('/stats', validate(statsQuerySchema, 'query'), async (req, res, next) => {
  try {
    const data = await statsService.getDashboard(req.query);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
