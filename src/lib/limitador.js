// Limitador de peticiones sencillo (ventana fija, en memoria, sin dependencias).
// Protege el login frente a ataques de fuerza bruta y el registro, el contacto
// y las pujas frente a abusos. Para una sola instancia de Node es suficiente;
// con varias instancias habría que llevarlo a una BD compartida (p. ej. Redis).
const { HttpError } = require('./errores');

function crearLimitador({ ventanaMs, max, mensaje, clave = (req) => req.ip }) {
  const contadores = new Map(); // clave -> { n, reinicia }

  const limpieza = setInterval(() => {
    const ahora = Date.now();
    for (const [k, c] of contadores) if (c.reinicia <= ahora) contadores.delete(k);
  }, ventanaMs);
  limpieza.unref();

  function middleware(req, res, next) {
    if (process.env.DESACTIVAR_LIMITES === '1') return next();
    const k = clave(req);
    const ahora = Date.now();
    let c = contadores.get(k);
    if (!c || c.reinicia <= ahora) { c = { n: 0, reinicia: ahora + ventanaMs }; contadores.set(k, c); }
    c.n += 1;
    if (c.n > max) {
      res.set('Retry-After', String(Math.ceil((c.reinicia - ahora) / 1000)));
      return next(new HttpError(429, mensaje || 'Demasiadas peticiones. Espera un momento y vuelve a intentarlo.'));
    }
    next();
  }
  middleware.reiniciar = () => contadores.clear();
  return middleware;
}

module.exports = { crearLimitador };
