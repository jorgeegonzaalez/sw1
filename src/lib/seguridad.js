// Cabeceras HTTP de seguridad (lo esencial de "helmet", sin dependencias).
//  - Content-Security-Policy: solo se ejecuta JS servido por nuestro propio dominio,
//    así que aunque se colase HTML en algún sitio no podría cargar scripts externos.
//    'unsafe-inline' en estilos porque algunas páginas usan atributos style="".
//  - X-Content-Type-Options: el navegador no "adivina" el tipo de las fotos subidas.
//  - frame-ancestors / X-Frame-Options: nadie puede meter la web en un iframe (clickjacking).
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self' ws: wss:",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

function cabecerasSeguridad(_req, res, next) {
  res.set({
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
  next();
}

module.exports = { cabecerasSeguridad };
