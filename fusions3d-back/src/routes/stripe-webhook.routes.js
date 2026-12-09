const express = require('express');
const controller = require('../controllers/stripe-webhook.controller');

const router = express.Router();

// Stripe necesita el body crudo para verificar la firma, así que este router se monta
// antes del express.json() global en app.js. Sin _auth: la autenticación es la firma.
router.post('/', express.raw({ type: 'application/json', limit: '1mb' }), controller.receive);

module.exports = router;
