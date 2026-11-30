// PujaCampus · servidor principal (Node.js + Express + Socket.IO + SQLite)
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const http = require('http');
const express = require('express');
const session = require('express-session');
const { Server } = require('socket.io');

const db = require('./db/database');
const { sembrarSiVacia } = require('./db/seed');
const { cargarUsuario, protegerPaginas } = require('./middleware/auth');
const { HttpError, manejadorErrores } = require('./lib/errores');
const tr = require('./lib/tiempoReal');
const subastas = require('./lib/subastas');
const socketRT = require('./realtime/socket');
const { AlmacenSQLite } = require('./lib/sesiones');
const { cabecerasSeguridad } = require('./lib/seguridad');

const PORT = process.env.PORT !== undefined ? Number(process.env.PORT) : 3000; // PORT=0 -> puerto libre (tests)
const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
const EN_PRODUCCION = process.env.NODE_ENV === 'production';

// Secreto de la cookie de sesión. Si no se define SESSION_SECRET (o se deja el de ejemplo),
// se genera uno aleatorio y se guarda en la carpeta de datos, para que nadie pueda
// falsificar cookies con un secreto conocido y las sesiones sigan valiendo tras reiniciar.
function obtenerSecreto() {
  const definido = process.env.SESSION_SECRET;
  if (definido && definido !== 'cambia-este-secreto' && definido.length >= 16) return definido;
  if (definido) console.warn('[config] SESSION_SECRET es demasiado corto o es el de ejemplo: se usará uno generado.');
  const fichero = path.join(path.dirname(db.DB_FILE), '.session-secret');
  try { return fs.readFileSync(fichero, 'utf8').trim(); } catch { /* aún no existe */ }
  const nuevo = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(fichero, nuevo, { mode: 0o600 });
  return nuevo;
}
const secreto = obtenerSecreto();

sembrarSiVacia();

const app = express();
app.set('publicDir', PUBLIC_DIR);
app.set('trust proxy', 1); // necesario detrás del proxy HTTPS de Render/Railway
app.disable('x-powered-by');

const sesion = session({
  name: 'pujacampus.sid',
  secret: secreto,
  store: new AlmacenSQLite(), // sesiones en SQLite: sobreviven a reinicios
  resave: false,
  saveUninitialized: false,
  rolling: true, // la sesión se renueva mientras el usuario la usa
  cookie: { httpOnly: true, sameSite: 'lax', secure: EN_PRODUCCION ? 'auto' : false, maxAge: 7 * 24 * 3600 * 1000 },
});

app.use(cabecerasSeguridad);
app.get('/salud', (_req, res) => res.json({ ok: true })); // comprobación de estado para Docker / la nube
// Recursos estáticos públicos ANTES de la sesión: no hace falta leer la sesión para servir CSS, JS o imágenes
for (const dir of ['css', 'js', 'img']) app.use('/' + dir, express.static(path.join(PUBLIC_DIR, dir), { maxAge: '1h' }));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false }));
app.use(sesion);
app.use(cargarUsuario);

// ---------- API REST ----------
app.use('/api/auth', require('./routes/auth'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', require('./routes/productos'));
app.use('/api', require('./routes/usuarios'));
app.use('/api', require('./routes/mensajes'));
app.use('/api', require('./routes/contacto'));
app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Ruta de la API no encontrada')));

// ---------- Front-end ----------
app.use(protegerPaginas);
app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));
app.use((req, res, next) => {
  if (req.method === 'GET' && req.accepts('html')) return res.status(404).sendFile('404.html', { root: PUBLIC_DIR });
  next(new HttpError(404, 'No encontrado'));
});

app.use(manejadorErrores);

// ---------- Socket.IO ----------
const server = http.createServer(app);
const io = new Server(server);
io.engine.use(sesion); // comparte la sesión de Express con los sockets
tr.init(io);
socketRT.configurar(io);

// Cierre automático de subastas vencidas (cada 5 s)
const temporizador = subastas.iniciarCierreAutomatico(5000);

server.listen(PORT, () => {
  console.log(`PujaCampus escuchando en http://localhost:${server.address().port}`);
});

module.exports = { app, server, io, cerrar }; // para los tests

// Cierre ordenado (Ctrl+C / docker stop / fin de los tests)
function cerrar() {
  clearInterval(temporizador);
  return new Promise((resolve) => { io.close(() => { if (db.open) db.close(); resolve(); }); });
}
function apagar() {
  cerrar().then(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', apagar);
process.on('SIGTERM', apagar);
process.on('unhandledRejection', (err) => console.error('[unhandledRejection]', err));
