const RefreshToken = require('../models/refresh-token.model');

class RefreshTokenRepository {
  async create(tokenId, userId, expiresAt) {
    await RefreshToken.create({ tokenId, userId, expiresAt });
  }

  /**
   * Marca el token como usado en una sola operación atómica. Si dos peticiones llegan a la vez
   * con el mismo token, solo una obtiene el documento; la otra recibe null.
   */
  consume(tokenId, userId) {
    const now = new Date();
    return RefreshToken.findOneAndUpdate(
      { tokenId, userId, revokedAt: null, expiresAt: { $gt: now } },
      { $set: { revokedAt: now, rotatedAt: now } },
      { new: true }
    ).lean();
  }

  /** Indica si el token se renovó hace menos de `graceMs` (otra pestaña ganó la carrera). */
  async wasRecentlyRotated(tokenId, userId, graceMs) {
    const since = new Date(Date.now() - graceMs);
    const token = await RefreshToken.exists({ tokenId, userId, rotatedAt: { $gte: since } });
    return Boolean(token);
  }

  async revoke(tokenId) {
    await RefreshToken.updateOne(
      { tokenId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  }

  /** Cierra todas las sesiones del usuario (cambio de contraseña, desactivación o borrado). */
  async revokeAllForUser(userId) {
    await RefreshToken.updateMany(
      { userId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  }
}

module.exports = new RefreshTokenRepository();
