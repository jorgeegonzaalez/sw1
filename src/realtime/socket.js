// Socket.IO: comunicación en tiempo real entre front-end y back-end.
//  - Pujas en directo: el cliente se une a la sala "producto:<id>" y recibe "puja:nueva".
//  - Chat: sala "conversacion:<id>", eventos "chat:mensaje" y "chat:escribiendo".
//  - Avisos personales: sala "usuario:<id>".
// La sesión de Express se comparte con Socket.IO para saber quién es cada socket.
const db = require('../db/database');
const tr = require('../lib/tiempoReal');
const { enviarMensaje, cargarConversacion } = require('../routes/mensajes');

function usuarioDelSocket(socket) {
  const id = socket.request.session && socket.request.session.usuarioId;
  if (!id) return null;
  const u = db.prepare('SELECT id, nombre, rol, bloqueado FROM usuarios WHERE id = ?').get(id);
  return u && !u.bloqueado ? u : null;
}

// ¿Sigue activo? (un admin puede bloquearlo con el socket ya abierto)
function sigueActivo(usuario) {
  const u = usuario && db.prepare('SELECT bloqueado FROM usuarios WHERE id = ?').get(usuario.id);
  return !!u && !u.bloqueado;
}

// Antispam del chat: como máximo 15 mensajes cada 10 segundos por socket
function crearLimiteChat(max = 15, ventanaMs = 10000) {
  let n = 0; let reinicia = 0;
  return () => {
    const ahora = Date.now();
    if (ahora >= reinicia) { n = 0; reinicia = ahora + ventanaMs; }
    n += 1;
    return n <= max;
  };
}

function configurar(io) {
  io.on('connection', (socket) => {
    const usuario = usuarioDelSocket(socket);
    const permiteMensaje = crearLimiteChat();

    if (usuario) {
      socket.join('usuario:' + usuario.id);
      if (usuario.rol === 'admin') socket.join('admins');
      const antes = tr.estaConectado(usuario.id);
      tr.marcarConectado(usuario.id, +1);
      if (!antes) io.emit('usuario:estado', { usuarioId: usuario.id, enLinea: true });
    }

    // Seguir una subasta en directo (también invitados)
    socket.on('producto:seguir', (productoId) => {
      const id = Number(productoId);
      if (Number.isInteger(id) && id > 0) socket.join('producto:' + id);
    });
    socket.on('producto:dejar', (productoId) => socket.leave('producto:' + Number(productoId)));

    // Unirse a una conversación (se comprueba que participa)
    socket.on('chat:unirse', (conversacionId, ack) => {
      try {
        if (!usuario) throw new Error('Tienes que iniciar sesión');
        const c = cargarConversacion(conversacionId, usuario.id);
        for (const sala of socket.rooms) if (sala.startsWith('conversacion:')) socket.leave(sala);
        socket.join('conversacion:' + c.id);
        if (typeof ack === 'function') ack({ ok: true });
      } catch (err) {
        if (typeof ack === 'function') ack({ ok: false, error: err.message });
      }
    });

    // Enviar mensaje de chat. ack devuelve el mensaje guardado o el error.
    socket.on('chat:mensaje', (datos, ack) => {
      try {
        if (!usuario) throw new Error('Tienes que iniciar sesión');
        if (!sigueActivo(usuario)) { socket.disconnect(true); throw new Error('Tu cuenta está bloqueada'); }
        if (!permiteMensaje()) throw new Error('Vas demasiado rápido. Espera unos segundos antes de enviar más mensajes.');
        const msg = enviarMensaje(datos && datos.conversacionId, usuario, datos && datos.texto);
        if (typeof ack === 'function') ack({ ok: true, mensaje: msg });
      } catch (err) {
        if (typeof ack === 'function') ack({ ok: false, error: err.message || 'No se pudo enviar el mensaje' });
      }
    });

    // "Fulanito está escribiendo..."
    socket.on('chat:escribiendo', (conversacionId) => {
      if (!usuario) return;
      const sala = 'conversacion:' + Number(conversacionId);
      if (socket.rooms.has(sala)) socket.to(sala).emit('chat:escribiendo', { conversacionId: Number(conversacionId), nombre: usuario.nombre.split(' ')[0] });
    });

    // Marcar como leídos los mensajes que llegan con el chat abierto
    socket.on('chat:leido', (conversacionId) => {
      if (!usuario) return;
      try {
        const c = cargarConversacion(conversacionId, usuario.id);
        db.prepare('UPDATE mensajes SET leido = 1 WHERE conversacion_id = ? AND emisor_id != ?').run(c.id, usuario.id);
      } catch { /* conversación ajena: se ignora */ }
    });

    socket.on('disconnect', () => {
      if (usuario && !tr.marcarConectado(usuario.id, -1)) {
        io.emit('usuario:estado', { usuarioId: usuario.id, enLinea: false });
      }
    });

    socket.on('error', (err) => console.error('[socket]', err.message));
  });
}

module.exports = { configurar };
