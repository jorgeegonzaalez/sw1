// Middlewares de control de acceso según el rol (invitado / usuario / admin)
const db = require('../db/database');
const { HttpError } = require('../lib/errores');

// Carga el usuario de la sesión (si lo hay) en req.usuario
function cargarUsuario(req, _res, next) {
  req.usuario = null;
  if (req.session && req.session.usuarioId) {
    const u = db.prepare('SELECT id, nombre, email, grado, rol, bloqueado, creado_en FROM usuarios WHERE id = ?')
      .get(req.session.usuarioId);
    if (u && !u.bloqueado) req.usuario = u;
    else req.session.usuarioId = null; // usuario borrado o bloqueado: se cierra su sesión
  }
  next();
}

function requiereLogin(req, _res, next) {
  if (!req.usuario) return next(new HttpError(401, 'Tienes que iniciar sesión para hacer esto'));
  next();
}

function requiereAdmin(req, _res, next) {
  if (!req.usuario) return next(new HttpError(401, 'Tienes que iniciar sesión para hacer esto'));
  if (req.usuario.rol !== 'admin') return next(new HttpError(403, 'Solo los administradores pueden hacer esto'));
  next();
}

// Protección de las PÁGINAS html (no de la API): redirige a login o muestra 403
function protegerPaginas(req, res, next) {
  const p = req.path.replace(/\.html$/, '');
  const soloRegistrados = ['/publicar', '/mensajes'];
  const perfilPropio = p === '/perfil' && !req.query.id;
  if ((soloRegistrados.includes(p) || perfilPropio) && !req.usuario) {
    return res.redirect('/login.html?next=' + encodeURIComponent(req.originalUrl));
  }
  if (p === '/admin') {
    if (!req.usuario) return res.redirect('/login.html?next=' + encodeURIComponent(req.originalUrl));
    if (req.usuario.rol !== 'admin') return res.status(403).sendFile('403.html', { root: req.app.get('publicDir') });
  }
  next();
}

module.exports = { cargarUsuario, requiereLogin, requiereAdmin, protegerPaginas };
