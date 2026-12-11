const express = require('express');
const controller = require('../controllers/stripe-webhook.controller');

const router = express.Router();

// Stripe necesita el body crudo para verificar la firma, así que este router se monta
// antes del express.json() global en app.js. Sin _auth: la autenticación es la firma.
router.post('/', express.raw({ type: 'application/json', limit: '1mb' }), controller.receive);

// Cualquier otro método no debe caer en las rutas autenticadas de /api/payments.
router.all('/', (req, res) => {
  res.set('Allow', 'POST').status(405).json({
    success: false,
    error: { code: 'METHOD_NOT_ALLOWED', message: 'Método no permitido' }
  });
});

module.exports = router;
