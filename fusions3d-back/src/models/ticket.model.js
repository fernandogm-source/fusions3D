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
    }
  },
  {
    collection: 'tickets',
    versionKey: false,
    timestamps: true
  }
);

module.exports = mongoose.model('Ticket', ticketSchema);
