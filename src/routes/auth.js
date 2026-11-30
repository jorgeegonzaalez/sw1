// Registro, inicio y cierre de sesión (RF1)
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db/database');
const { HttpError, asyncHandler } = require('../lib/errores');
const { validarRegistro, validarLogin, validarCambioPassword } = require('../lib/validacion');
const { requiereLogin } = require('../middleware/auth');
const { crearLimitador } = require('../lib/limitador');
const { cerrarSesionesDe } = require('../lib/sesiones');

const router = express.Router();

// Fuerza bruta: como máximo 10 intentos de login por IP y correo cada 15 minutos
const limiteLogin = crearLimitador({
  ventanaMs: 15 * 60 * 1000, max: 10,
  clave: (req) => req.ip + '|' + String((req.body && req.body.email) || '').toLowerCase(),
  mensaje: 'Demasiados intentos de inicio de sesión. Espera unos minutos y vuelve a intentarlo.',
});
const limiteRegistro = crearLimitador({ ventanaMs: 60 * 60 * 1000, max: 10, mensaje: 'Se han creado demasiadas cuentas desde tu conexión. Inténtalo más tarde.' });
const limitePassword = crearLimitador({ ventanaMs: 15 * 60 * 1000, max: 10, clave: (req) => 'pw|' + (req.session && req.session.usuarioId) });

// Hash "de relleno": si el correo no existe comparamos igualmente contra él para que
// la respuesta tarde lo mismo y no se pueda averiguar qué correos están registrados.
const HASH_FALSO = bcrypt.hashSync('no-es-una-contrasena-real', 10);

function datosSesion(u) {
  const noLeidos = db.prepare(`
    SELECT COUNT(*) AS n FROM mensajes m JOIN conversaciones c ON c.id = m.conversacion_id
    WHERE m.leido = 0 AND m.emisor_id != ? AND (c.comprador_id = ? OR c.vendedor_id = ?)`).get(u.id, u.id, u.id).n;
  const avisos = db.prepare('SELECT COUNT(*) AS n FROM avisos WHERE usuario_id = ? AND leido = 0').get(u.id).n;
  return { id: u.id, nombre: u.nombre, email: u.email, grado: u.grado, rol: u.rol, mensajesSinLeer: noLeidos, avisosSinLeer: avisos };
}

// POST /api/auth/registro -> crea la cuenta e inicia sesión
router.post('/registro', limiteRegistro, asyncHandler(async (req, res) => {
  const d = validarRegistro(req.body);
  if (db.prepare('SELECT 1 FROM usuarios WHERE email = ?').get(d.email)) {
    throw new HttpError(409, 'Ya existe una cuenta con ese correo', { email: 'Ese correo ya está registrado' });
  }
  const hash = await bcrypt.hash(d.password, 10);
  const info = db.prepare('INSERT INTO usuarios (nombre, email, password_hash, grado, creado_en) VALUES (?,?,?,?,?)')
    .run(d.nombre, d.email, hash, d.grado, Date.now());
  const u = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(info.lastInsertRowid);
  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: 'Cuenta creada, pero no se pudo iniciar la sesión' });
    req.session.usuarioId = u.id;
    res.status(201).json({ usuario: datosSesion(u) });
  });
}));

// POST /api/auth/login
router.post('/login', limiteLogin, asyncHandler(async (req, res) => {
  const { email, password } = validarLogin(req.body);
  const u = db.prepare('SELECT * FROM usuarios WHERE email = ?').get(email);
  // Mismo mensaje (y mismo tiempo) si no existe el correo o la contraseña es incorrecta
  const correcta = await bcrypt.compare(password, u ? u.password_hash : HASH_FALSO);
  if (!u || !correcta) {
    throw new HttpError(401, 'Correo o contraseña incorrectos');
  }
  if (u.bloqueado) throw new HttpError(403, 'Tu cuenta está bloqueada. Contacta con la administración.');
  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: 'No se pudo iniciar la sesión' });
    req.session.usuarioId = u.id;
    res.json({ usuario: datosSesion(u) });
  });
}));

// POST /api/auth/logout
router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('pujacampus.sid');
    res.status(204).end();
  });
});

// PUT /api/auth/password { actual, nueva, nueva2 } -> cambiar la contraseña
// Cierra el resto de sesiones abiertas del usuario (otros navegadores / dispositivos).
router.put('/password', requiereLogin, limitePassword, asyncHandler(async (req, res) => {
  const d = validarCambioPassword(req.body);
  const u = db.prepare('SELECT password_hash FROM usuarios WHERE id = ?').get(req.usuario.id);
  if (!(await bcrypt.compare(d.actual, u.password_hash))) {
    throw new HttpError(422, 'La contraseña actual no es correcta', { actual: 'La contraseña actual no es correcta' });
  }
  const hash = await bcrypt.hash(d.nueva, 10);
  db.prepare('UPDATE usuarios SET password_hash = ? WHERE id = ?').run(hash, req.usuario.id);
  cerrarSesionesDe(req.usuario.id, req.sessionID);
  res.json({ ok: true });
}));

// GET /api/auth/yo -> quién soy (o null si invitado)
router.get('/yo', (req, res) => {
  res.json({ usuario: req.usuario ? datosSesion(req.usuario) : null });
});

module.exports = router;
