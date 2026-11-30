// Punto único para emitir eventos de Socket.IO desde cualquier parte del servidor
// (rutas REST, tarea de cierre de subastas...). server.js llama a init(io) al arrancar.
const db = require('../db/database');

let io = null;
const conectados = new Map(); // usuarioId -> nº de sockets abiertos (para "En línea")

function init(instancia) { io = instancia; }
function getIO() { return io; }

function emitir(sala, evento, datos) {
  if (io) io.to(sala).emit(evento, datos);
}
function emitirATodos(evento, datos) {
  if (io) io.emit(evento, datos);
}

// Crea un aviso en la BD y se lo envía al usuario al instante si está conectado
function avisar(usuarioId, texto, enlace) {
  const ahora = Date.now();
  const info = db.prepare('INSERT INTO avisos (usuario_id, texto, enlace, creado_en) VALUES (?,?,?,?)')
    .run(usuarioId, texto, enlace || null, ahora);
  emitir('usuario:' + usuarioId, 'aviso:nuevo', { id: info.lastInsertRowid, texto, enlace, creado_en: ahora });
}

function marcarConectado(usuarioId, delta) {
  const n = (conectados.get(usuarioId) || 0) + delta;
  if (n <= 0) conectados.delete(usuarioId); else conectados.set(usuarioId, n);
  return n > 0;
}
function estaConectado(usuarioId) { return conectados.has(usuarioId); }

module.exports = { init, getIO, emitir, emitirATodos, avisar, marcarConectado, estaConectado };
