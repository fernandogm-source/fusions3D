const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema(
  {
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
      index: true
    },
    variantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PrintVariant',
      required: true
    },
    // Copia de los datos del producto al comprar: la factura no cambia si después se edita el catálogo.
    // En pedidos antiguos no existen y se leen de la variante.
    sku: { type: String, default: null },
    printName: { type: String, default: null },
    materialName: { type: String, default: null },
    color: { type: String, default: null },
    // Precio unitario de venta (IVA incluido).
    price: {
      type: Number,
      required: true,
      min: 0
    },
    // Coste unitario en el momento de la compra, para calcular el margen.
    costPrice: {
      type: Number,
      min: 0,
      default: null
    },
    quantity: {
      type: Number,
      required: true,
      min: 1
    }
  },
  {
    collection: 'order_items',
    versionKey: false,
    timestamps: true
  }
);

module.exports = mongoose.model('OrderItem', orderItemSchema);
