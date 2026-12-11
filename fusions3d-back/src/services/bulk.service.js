const { markBulkRequest } = require('../utils/request-context.util');

/**
 * Ejecuta una acción en bloque llamando, uno a uno, al método individual del servicio.
 * Así se aplican las mismas reglas que al hacerlo de uno en uno (dependencias, último admin…).
 * Un error en un elemento no detiene al resto: se devuelve en `failed` con su motivo.
 *
 * `service` debe implementar `setActiveTo(id, active, requesterId)`, `softDelete(id, requesterId)`
 * y `restore(id, requesterId)`.
 */
async function runBulk(service, { ids, action }, requesterId) {
  markBulkRequest();

  const succeeded = [];
  const failed = [];

  for (const id of ids) {
    try {
      switch (action) {
        case 'activate':
          await service.setActiveTo(id, true, requesterId);
          break;
        case 'deactivate':
          await service.setActiveTo(id, false, requesterId);
          break;
        case 'soft-delete':
          await service.softDelete(id, requesterId);
          break;
        case 'restore':
          await service.restore(id, requesterId);
          break;
        default:
          throw new Error(`Acción no soportada: ${action}`);
      }
      succeeded.push(id);
    } catch (error) {
      if (!error.statusCode || error.statusCode >= 500) {
        console.error(`[bulk] ${action} ${id}:`, error);
      }
      failed.push({
        id,
        code: error.code ?? 'INTERNAL_ERROR',
        message: error.statusCode && error.statusCode < 500 ? error.message : 'Error interno del servidor'
      });
    }
  }

  return { action, succeeded, failed };
}

module.exports = { runBulk };
