function notFoundHandler(req, _res, next) {
  const error = new Error(`Ruta no encontrada: ${req.method} ${req.originalUrl}`);
  error.statusCode = 404;
  error.code = 'ROUTE_NOT_FOUND';
  next(error);
}

function errorHandler(error, _req, res, _next) {
  let statusCode = error.statusCode || 500;
  let code = error.code || 'INTERNAL_ERROR';
  let message = error.message || 'Error interno del servidor';
  let details = undefined;

  if (error.name === 'ZodError') {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = 'Error de validación en los datos enviados';
    details = (error.issues || error.errors || []).map((err) => ({
      field: err.path.join('.'),
      message: err.message
    }));
  }

  if (error.name === 'ValidationError') {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = Object.values(error.errors).map((item) => item.message).join(', ');
  }

  if (error.name === 'CastError') {
    statusCode = 400;
    code = 'INVALID_ID';
    message = `ID inválido: ${error.value}`;
  }

  if (error.code === 11000) {
    statusCode = 409;

    const fields = Object.keys(error.keyPattern ?? error.keyValue ?? {});
    const indexName = error.message?.match(/index: ([^\s]+)/)?.[1] ?? null;
    const fieldText = fields.join(', ') || indexName || 'identificador único';

    code = fields.length === 1 ? `DUPLICATE_${fields[0].toUpperCase()}` : 'DUPLICATE_KEY';
    message = `Ya existe un registro con el mismo identificador único (${fieldText})`;

    console.error('[E11000]', error.message);
  }

  if (statusCode >= 500) {
    console.error(error);
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      ...(details && { details }),
      ...(process.env.NODE_ENV === 'development' && statusCode >= 500 ? { stack: error.stack } : {})
    }
  });
}

module.exports = { notFoundHandler, errorHandler };
