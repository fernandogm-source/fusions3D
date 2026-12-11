/**
 * Asigna número correlativo (F<año>-000001) a las facturas emitidas antes de que existiera la numeración,
 * y completa `subtotal`, `fulfillmentStatus` e `issuedAt` en los datos antiguos.
 * Las facturas se numeran por orden de emisión dentro de cada año. Es idempotente: las que ya tienen
 * número no se tocan y el contador continúa desde el último número usado.
 *
 * Uso: npm run migrate:invoice-numbers
 */
require('dotenv').config();

const mongoose = require('mongoose');
const { connectDB } = require('../src/config/database');
const Order = require('../src/models/order.model');
const Ticket = require('../src/models/ticket.model');
const Counter = require('../src/models/counter.model');

const yearFormatter = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Madrid', year: 'numeric' });

async function main() {
  await connectDB();

  const subtotals = await Order.updateMany(
    { subtotal: { $exists: false } },
    [{ $set: { subtotal: '$amount', discount: { $ifNull: ['$discount', 0] } } }]
  );
  const fulfillment = await Order.updateMany(
    { fulfillmentStatus: { $exists: false } },
    { $set: { fulfillmentStatus: 'unfulfilled' } }
  );
  console.log(`Pedidos con subtotal completado: ${subtotals.modifiedCount}`);
  console.log(`Pedidos con estado de envío inicial: ${fulfillment.modifiedCount}`);

  const tickets = await Ticket.find({ status: 'issued', $or: [{ number: { $exists: false } }, { number: null }] })
    .sort({ updatedAt: 1, _id: 1 })
    .lean();

  let assigned = 0;
  for (const ticket of tickets) {
    const issuedAt = ticket.issuedAt ?? ticket.updatedAt ?? ticket.createdAt ?? new Date();
    const year = yearFormatter.format(issuedAt);
    const counter = await Counter.findOneAndUpdate(
      { _id: `invoice-${year}` },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    ).lean();
    const number = `F${year}-${String(counter.seq).padStart(6, '0')}`;

    await Ticket.updateOne({ _id: ticket._id }, { $set: { number, issuedAt } });
    assigned++;
  }

  console.log(`Facturas numeradas: ${assigned}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
