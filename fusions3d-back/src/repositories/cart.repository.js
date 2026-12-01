const Cart = require('../models/cart.model');
const CartItem = require('../models/cart-item.model');

const DUPLICATE_KEY = 11000;

class CartRepository {
  /** Crea el carrito del usuario si no existe. Fuera de transacción: el upsert concurrente puede dar 11000 y se ignora. */
  async ensureCart(userId) {
    try {
      await Cart.updateOne({ userId }, { $setOnInsert: { totalItems: 0, totalPrice: 0, version: 0 } }, { upsert: true });
    } catch (error) {
      if (error.code !== DUPLICATE_KEY) throw error;
    }
  }

  /** Escribe en el documento del carrito dentro de la transacción: las mutaciones del mismo usuario se serializan. Devuelve la versión previa. */
  async lockCart(userId, session) {
    return Cart.findOneAndUpdate({ userId }, { $inc: { version: 1 } }, { session, new: false }).lean();
  }

  async findVersion(userId) {
    const cart = await Cart.findOne({ userId }).select('version').lean();
    return cart?.version ?? 0;
  }

  async findItemsByUser(userId, session) {
    return CartItem.find({ userId }).select('variantId quantity totalPrice').session(session).lean();
  }

  async incrementOrInsert(userId, variantId, session) {
    await CartItem.updateOne({ userId, variantId }, { $inc: { quantity: 1 } }, { upsert: true, session });
  }

  async incrementQuantity(userId, variantId, session) {
    const result = await CartItem.updateOne({ userId, variantId }, { $inc: { quantity: 1 } }, { session });
    return result.matchedCount === 1;
  }

  async decrementQuantity(userId, variantId, session) {
    const result = await CartItem.updateOne(
      { userId, variantId, quantity: { $gt: 1 } },
      { $inc: { quantity: -1 } },
      { session }
    );
    return result.modifiedCount === 1;
  }

  async deleteItem(userId, variantId, session) {
    const result = await CartItem.deleteOne({ userId, variantId }, { session });
    return result.deletedCount === 1;
  }

  async deleteAllByUser(userId, session) {
    await CartItem.deleteMany({ userId }, { session });
  }

  async updateItemTotal(itemId, totalPrice, session) {
    await CartItem.updateOne({ _id: itemId }, { $set: { totalPrice } }, { session });
  }

  async saveTotals(userId, { totalItems, totalPrice }, session) {
    await Cart.updateOne({ userId }, { $set: { totalItems, totalPrice } }, { session });
  }
}

module.exports = new CartRepository();
