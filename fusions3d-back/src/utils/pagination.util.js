const { escapeRegex } = require('./search.util');

/** `skip` y `limit` de Mongo a partir de la página (empieza en 1). */
function toSkipLimit(page, limit) {
  return { skip: (page - 1) * limit, limit };
}

/** Orden estable: el campo pedido y `_id` para desempatar. */
function buildSort(sort, dir) {
  const direction = dir === 'desc' ? -1 : 1;
  return { [sort]: direction, _id: direction };
}

/** Filtro base de los listados del panel: elementos eliminados (papelera) o no eliminados. */
function buildViewFilter(view) {
  return { deletedAt: view === 'trash' ? { $ne: null } : null };
}

/** Expresión regular de búsqueda literal, sin distinguir mayúsculas. */
function searchRegex(search) {
  return { $regex: escapeRegex(search), $options: 'i' };
}

/** Respuesta común de los listados paginados. */
function toPage(items, total, page, limit) {
  return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
}

module.exports = { toSkipLimit, buildSort, buildViewFilter, searchRegex, toPage };
