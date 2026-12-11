const mongoose = require('mongoose');

/** Contadores atómicos (p. ej. `invoice-2026` para numerar facturas sin huecos ni duplicados). */
const counterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 }
  },
  {
    collection: 'counters',
    versionKey: false
  }
);

module.exports = mongoose.model('Counter', counterSchema);
