const { runWithRequest } = require('../utils/request-context.util');

/** Guarda la petición en el contexto asíncrono para que la auditoría sepa quién hace cada cambio. */
function requestContext(req, _res, next) {
  runWithRequest(req, next);
}

module.exports = { requestContext };
