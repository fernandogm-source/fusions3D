const mongoose = require('mongoose');

const ticketSchema = new mongoose.Schema(
  {
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
      unique: true
    },
    amount: {
      type: Number,
      required: true,
      min: 0
    },
    status: {
      type: String,
      enum: ['pending', 'issued', 'cancelled'],
      default: 'pending'
    },
    // Número de factura correlativo por año (F2026-000001). Solo existe cuando se emite.
    number: {
      type: String,
      trim: true,
      default: undefined
    },
    issuedAt: {
      type: Date,
      default: null
    },
    // Datos del cliente al comprar, para que la factura no cambie si edita su perfil.
    billing: {
      name: { type: String, default: null },
      email: { type: String, default: null },
      address: { type: String, default: null }
    }
  },
  {
    collection: 'tickets',
    versionKey: false,
    timestamps: true
  }
);

ticketSchema.index({ number: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('Ticket', ticketSchema);
