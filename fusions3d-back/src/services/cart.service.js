const repository = require('../repositories/cart.repository');
const shopRepository = require('../repositories/shop.repository');
const idempotencyRepository = require('../repositories/idempotency.repository');
const { withTransaction } = require('../utils/transaction.util');
const { AppError } = require('../utils/app.error');

const roundCurrency = (value) => Math.round(value * 100) / 100;

class CartService {
  async getCart(userId) {
    const { items, totalItems, totalPrice } = await this.build(userId);
    const version = await repository.findVersion(userId);

    return { items, totalItems, totalPrice, version };
  }

  async addItem(userId, variantId, idempotency) {
    return this.mutate(userId, idempotency, async (session) => {
      await this.resolveVisible(variantId);
      await repository.incrementOrInsert(userId, variantId, session);

      return this.sync(userId, session);
    });
  }

  async changeQuantity(userId, variantId, action, idempotency) {
    return this.mutate(userId, idempotency, async (session) => {
      await this.resolveVisible(variantId);

      let changed;
      if (action === 'increment') {
        changed = await repository.incrementQuantity(userId, variantId, session);
      } else {
        changed =
          (await repository.decrementQuantity(userId, variantId, session)) ||
          (await repository.deleteItem(userId, variantId, session));
      }

      if (!changed) {
        throw new AppError('Producto no encontrado en el carrito', 404, 'CART_ITEM_NOT_FOUND');
      }

      return this.sync(userId, session);
    });
  }

  async removeItem(userId, variantId, idempotency) {
    return this.mutate(userId, idempotency, async (session) => {
      if (!(await repository.deleteItem(userId, variantId, session))) {
        throw new AppError('Producto no encontrado en el carrito', 404, 'CART_ITEM_NOT_FOUND');
      }

      return this.sync(userId, session);
    });
  }

  async clear(userId, idempotency) {
    return this.mutate(userId, idempotency, async (session) => {
      await repository.deleteAllByUser(userId, session);

      return this.sync(userId, session);
    });
  }

  /**
   * Ejecuta una mutación en una transacción. El carrito se bloquea primero, así que las
   * mutaciones del mismo usuario se serializan. Si la clave ya existe se devuelve la
   * respuesta guardada; los errores de dominio no se guardan, así que se reevalúan.
   * Si `expectedVersion` no coincide con la versión actual, la petición se rechaza con 409
   * para que el cliente no aplique cambios sobre datos desfasados. Antes se ejecuta la
   * operación: si falla por un motivo propio (p. ej. la línea ya no existe), se devuelve
   * ese error concreto; la transacción se revierte en cualquier caso.
   */
  async mutate(userId, { key, fingerprint, expectedVersion }, operation) {
    await repository.ensureCart(userId);

    return withTransaction(async (session) => {
      const cart = await repository.lockCart(userId, session);
      const currentVersion = cart?.version ?? 0;

      const stored = await idempotencyRepository.find(userId, key, session);
      if (stored) {
        if (stored.fingerprint !== fingerprint) {
          throw new AppError('La clave de idempotencia ya se usó con otra petición', 422, 'IDEMPOTENCY_KEY_REUSED');
        }
        return stored.body;
      }

      if (expectedVersion !== undefined && expectedVersion !== currentVersion) {
        await operation(session);
        throw new AppError(
          'El carrito se ha modificado en otro lugar. Se ha actualizado con la información real; revísala y vuelve a intentarlo.',
          409,
          'CART_OUTDATED'
        );
      }

      const body = { ...(await operation(session)), version: currentVersion + 1 };
      await idempotencyRepository.save({ userId, key, fingerprint, body }, session);

      return body;
    });
  }

  /** Recalcula precios y totales y los persiste. Solo se llama dentro de una mutación. */
  async sync(userId, session) {
    const { items, totalItems, totalPrice, staleLines } = await this.build(userId, session);

    for (const line of staleLines) {
      await repository.updateItemTotal(line.id, line.totalPrice, session);
    }
    await repository.saveTotals(userId, { totalItems, totalPrice }, session);

    return { items, totalItems, totalPrice };
  }

  /**
   * Calcula el carrito sin escribir. Las variantes no visibles se ocultan y no cuentan
   * en los totales, pero su línea se conserva.
   */
  async build(userId, session) {
    const lines = await repository.findItemsByUser(userId, session);
    const variants = await shopRepository.findVisibleVariantsByIds(lines.map((line) => line.variantId));
    const variantById = new Map(variants.map((variant) => [String(variant._id), variant]));
    const visibleLines = lines.filter((line) => variantById.has(String(line.variantId)));

    const covers = await shopRepository.findPrintCovers(
      [...new Set(visibleLines.map((line) => String(variantById.get(String(line.variantId)).printId)))]
    );
    const coverByPrintId = new Map();
    for (const cover of covers) {
      if (!coverByPrintId.has(String(cover.entityId))) coverByPrintId.set(String(cover.entityId), cover);
    }

    const items = [];
    const staleLines = [];
    for (const line of visibleLines) {
      const variant = variantById.get(String(line.variantId));
      const totalPrice = roundCurrency(variant.salePrice * line.quantity);

      if (line.totalPrice !== totalPrice) {
        staleLines.push({ id: line._id, totalPrice });
      }

      const cover = coverByPrintId.get(String(variant.printId));

      items.push({
        variantId: String(variant._id),
        variantSlug: variant.slug,
        sku: variant.sku,
        printName: variant.printName,
        printSlug: variant.printSlug,
        materialName: variant.materialName,
        color: variant.color,
        unitPrice: variant.salePrice,
        quantity: line.quantity,
        totalPrice,
        cover: cover ? { imageUrl: cover.imageUrl, altText: cover.altText } : null
      });
    }

    const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
    const totalPrice = roundCurrency(items.reduce((sum, item) => sum + item.totalPrice, 0));

    return { items, totalItems, totalPrice, staleLines };
  }

  async resolveVisible(variantId) {
    const [variant] = await shopRepository.findVisibleVariantsByIds([variantId]);

    if (!variant) {
      throw new AppError('Variante no encontrada', 404, 'VARIANT_NOT_FOUND');
    }

    return variant;
  }
}

module.exports = new CartService();
