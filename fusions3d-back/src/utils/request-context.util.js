const { AsyncLocalStorage } = require('node:async_hooks');

/**
 * Contexto de la petición en curso (quién la hace, desde qué IP y navegador).
 * Permite que los servicios registren la auditoría sin recibir `req` como parámetro.
 */
const storage = new AsyncLocalStorage();

function runWithRequest(req, next) {
  storage.run({ req, bulk: false }, next);
}

/** Marca la petición actual como acción en bloque (las entradas de auditoría lo indican). */
function markBulkRequest() {
  const store = storage.getStore();
  if (store) store.bulk = true;
}

/** Datos del autor de la petición actual, o null fuera de una petición HTTP (scripts, tests). */
function getRequestActor() {
  const store = storage.getStore();
  const req = store?.req;
  if (!req) return null;

  return {
    actorId: req.user?.id ?? null,
    actorEmail: req.user?.email ?? null,
    ip: req.ip ?? null,
    userAgent: req.get?.('user-agent')?.slice(0, 300) ?? null,
    bulk: store.bulk === true
  };
}

module.exports = { runWithRequest, markBulkRequest, getRequestActor };
