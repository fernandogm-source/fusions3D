const AuditLog = require('../models/audit-log.model');
const { getRequestActor } = require('../utils/request-context.util');

/** Campos que nunca se guardan en la auditoría. */
const SENSITIVE_KEYS = new Set(['password', 'passwordHash', 'token', 'refreshToken', 'accessToken']);
/** Campos que cambian solos y no aportan información. */
const IGNORED_KEYS = new Set(['_id', 'createdAt', 'updatedAt', 'dependencyIssues']);
const MAX_STRING = 500;

/** Convierte a JSON plano (ObjectId y Date a texto) y elimina datos sensibles. */
function sanitize(value, depth = 0) {
  if (value === null || value === undefined) return null;
  if (depth > 4) return '[…]';

  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitize(item, depth + 1));
  }

  if (value instanceof Date) return value.toISOString();

  if (typeof value === 'object') {
    if (typeof value.toHexString === 'function') return value.toHexString();

    // Referencias pobladas: se guarda solo el identificador, igual que si no estuvieran pobladas,
    // para que el antes y el después sean comparables.
    if (depth > 0 && value._id && (value.name || value.email || value.code || value.sku)) {
      return String(value._id);
    }

    const result = {};
    for (const [key, item] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(key) || IGNORED_KEYS.has(key)) continue;
      result[key] = sanitize(item, depth + 1);
    }
    return result;
  }

  if (typeof value === 'string' && value.length > MAX_STRING) {
    return `${value.slice(0, MAX_STRING)}…`;
  }

  return value;
}

/** Deja solo los campos que han cambiado entre `before` y `after`. */
function diff(before, after) {
  if (!before || !after) return { before, after };

  const changedBefore = {};
  const changedAfter = {};
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);

  // Ausente, null y lista vacía se consideran el mismo valor (p. ej. un documento sin poblar frente a uno poblado).
  const normalize = (value) => (value === undefined || value === null || (Array.isArray(value) && value.length === 0) ? null : value);

  for (const key of keys) {
    if (JSON.stringify(normalize(before[key])) !== JSON.stringify(normalize(after[key]))) {
      changedBefore[key] = before[key] ?? null;
      changedAfter[key] = after[key] ?? null;
    }
  }

  return { before: changedBefore, after: changedAfter };
}

function labelOf(doc) {
  if (!doc) return null;
  return doc.name ?? doc.email ?? doc.code ?? doc.sku ?? doc.username ?? null;
}

class AuditService {
  /**
   * Registra un cambio hecho desde el panel. Nunca rompe la operación principal:
   * si falla, solo se escribe en el log del servidor. Con `session` se guarda en la misma transacción.
   */
  async record({ action, entity, entityId, entityLabel, before = null, after = null }, session = null) {
    try {
      const actor = getRequestActor();

      // Solo se auditan acciones de usuarios autenticados (el registro público no es una acción del panel).
      if (!actor?.actorId) return;

      const changes = diff(sanitize(before), sanitize(after));

      if (action === 'update' && changes.before && Object.keys(changes.before).length === 0) {
        return;
      }

      await AuditLog.create([{
        actorId: actor?.actorId ?? null,
        actorEmail: actor?.actorEmail ?? null,
        action,
        entity,
        entityId,
        entityLabel: entityLabel ?? labelOf(after) ?? labelOf(before),
        changes,
        bulk: actor?.bulk ?? false,
        ip: actor?.ip ?? null,
        userAgent: actor?.userAgent ?? null
      }], session ? { session } : undefined);
    } catch (error) {
      if (session) throw error;
      console.error('[audit] No se pudo registrar el cambio:', error.message);
    }
  }
}

module.exports = new AuditService();
module.exports.sanitize = sanitize;
module.exports.diff = diff;
