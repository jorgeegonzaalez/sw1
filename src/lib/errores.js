// Gestión centralizada de errores.
// HttpError permite lanzar un error con su código HTTP desde cualquier ruta;
// el middleware final lo convierte en una respuesta JSON { error, detalles }.

class HttpError extends Error {
  constructor(status, mensaje, detalles) {
    super(mensaje);
    this.status = status;
    this.detalles = detalles;
  }
}

// Envuelve un manejador para que cualquier excepción llegue a next(err)
const asyncHandler = (fn) => (req, res, next) => {
  try {
    const r = fn(req, res, next);
    if (r && typeof r.catch === 'function') r.catch(next);
  } catch (err) {
    next(err);
  }
};

function manejadorErrores(err, req, res, _next) {
  // Errores de multer (subida de fotos)
  if (err && err.name === 'MulterError') {
    const msg = err.code === 'LIMIT_FILE_SIZE'
      ? 'Cada foto puede ocupar como máximo 2 MB'
      : err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE'
        ? 'Puedes subir como máximo 5 fotos'
        : 'Error al subir las fotos';
    return res.status(400).json({ error: msg });
  }
  // JSON mal formado en el cuerpo de la petición
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'El cuerpo de la petición no es un JSON válido' });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, detalles: err.detalles });
  }
  // Error inesperado: se registra en el servidor y se devuelve un mensaje genérico
  console.error('[ERROR]', req.method, req.originalUrl, err);
  res.status(500).json({ error: 'Ha ocurrido un error inesperado en el servidor. Inténtalo de nuevo.' });
}

module.exports = { HttpError, asyncHandler, manejadorErrores };
