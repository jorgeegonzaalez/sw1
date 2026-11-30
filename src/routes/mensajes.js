// Conversaciones de chat entre comprador y vendedor (RF8).
// La lista y el historial van por REST; los mensajes nuevos viajan por Socket.IO
// (ver realtime/socket.js). También se pueden enviar por REST como alternativa.
const express = require('express');
const db = require('../db/database');
const { HttpError } = require('../lib/errores');
const { requiereLogin } = require('../middleware/auth');
const v = require('../lib/validacion');
const tr = require('../lib/tiempoReal');
const productos = require('../lib/productos');
const { nombreCorto } = productos;

const router = express.Router();


function cargarConversacion(id, usuarioId) {
  const c = db.prepare('SELECT * FROM conversaciones WHERE id = ?').get(Number(id));
  if (!c) throw new HttpError(404, 'La conversación no existe');
  if (c.comprador_id !== usuarioId && c.vendedor_id !== usuarioId) throw new HttpError(403, 'No participas en esta conversación');
  return c;
}

// Guarda un mensaje y lo reparte en tiempo real. Lo usan REST y Socket.IO.
function enviarMensaje(conversacionId, usuario, texto) {
  const c = cargarConversacion(conversacionId, usuario.id);
  const t = v.validarMensajeChat(texto);
  const ahora = Date.now();
  const info = db.prepare('INSERT INTO mensajes (conversacion_id, emisor_id, texto, creado_en) VALUES (?,?,?,?)').run(c.id, usuario.id, t, ahora);
  const msg = { id: info.lastInsertRowid, conversacionId: c.id, emisorId: usuario.id, emisor: nombreCorto(usuario.nombre), texto: t, creado_en: ahora };
  tr.emitir('conversacion:' + c.id, 'chat:mensaje', msg);
  const otro = c.comprador_id === usuario.id ? c.vendedor_id : c.comprador_id;
  tr.emitir('usuario:' + otro, 'chat:notificacion', msg);
  return msg;
}

// GET /api/conversaciones
router.get('/conversaciones', requiereLogin, (req, res) => {
  const yo = req.usuario.id;
  const filas = db.prepare(`
    SELECT c.id, c.producto_id, p.titulo,
      CASE WHEN c.comprador_id = @yo THEN c.vendedor_id ELSE c.comprador_id END AS otro_id,
      u.nombre AS otro_nombre,
      (SELECT texto FROM mensajes m WHERE m.conversacion_id = c.id ORDER BY m.id DESC LIMIT 1) AS ultimo,
      (SELECT creado_en FROM mensajes m WHERE m.conversacion_id = c.id ORDER BY m.id DESC LIMIT 1) AS ultimo_en,
      (SELECT COUNT(*) FROM mensajes m WHERE m.conversacion_id = c.id AND m.leido = 0 AND m.emisor_id != @yo) AS sin_leer
    FROM conversaciones c
    JOIN productos p ON p.id = c.producto_id
    JOIN usuarios u ON u.id = CASE WHEN c.comprador_id = @yo THEN c.vendedor_id ELSE c.comprador_id END
    WHERE c.comprador_id = @yo OR c.vendedor_id = @yo
    ORDER BY COALESCE(ultimo_en, c.creado_en) DESC`).all({ yo });
  res.json(filas.map((f) => ({ ...f, otro_nombre: nombreCorto(f.otro_nombre), en_linea: tr.estaConectado(f.otro_id) })));
});

// POST /api/conversaciones { productoId } -> abre (o recupera) el chat con el vendedor
router.post('/conversaciones', requiereLogin, (req, res) => {
  const p = productos.obtener(Number(req.body.productoId));
  if (!p || p.situacion === 'eliminado') throw new HttpError(404, 'El anuncio no existe');
  if (p.vendedor_id === req.usuario.id) throw new HttpError(400, 'No puedes abrir un chat contigo mismo');
  let c = db.prepare('SELECT * FROM conversaciones WHERE producto_id = ? AND comprador_id = ?').get(p.id, req.usuario.id);
  let status = 200;
  if (!c) {
    const info = db.prepare('INSERT INTO conversaciones (producto_id, comprador_id, vendedor_id, creado_en) VALUES (?,?,?,?)')
      .run(p.id, req.usuario.id, p.vendedor_id, Date.now());
    c = { id: info.lastInsertRowid };
    status = 201;
  }
  res.status(status).json({ id: c.id });
});

// GET /api/conversaciones/:id/mensajes -> historial (y marca como leídos)
router.get('/conversaciones/:id/mensajes', requiereLogin, (req, res) => {
  const c = cargarConversacion(req.params.id, req.usuario.id);
  db.prepare('UPDATE mensajes SET leido = 1 WHERE conversacion_id = ? AND emisor_id != ?').run(c.id, req.usuario.id);
  const p = productos.formatear(productos.obtener(c.producto_id));
  const otroId = c.comprador_id === req.usuario.id ? c.vendedor_id : c.comprador_id;
  const otro = db.prepare('SELECT id, nombre FROM usuarios WHERE id = ?').get(otroId);
  const mensajes = db.prepare(`SELECT m.id, m.emisor_id AS emisorId, m.texto, m.creado_en FROM mensajes m
    WHERE m.conversacion_id = ? ORDER BY m.id ASC LIMIT 500`).all(c.id);
  res.json({ id: c.id, producto: p, otro: { id: otro.id, nombre: nombreCorto(otro.nombre), en_linea: tr.estaConectado(otro.id) }, mensajes });
});

// POST /api/conversaciones/:id/mensajes -> alternativa REST al envío por socket
router.post('/conversaciones/:id/mensajes', requiereLogin, (req, res) => {
  res.status(201).json(enviarMensaje(req.params.id, req.usuario, req.body.texto));
});

module.exports = router;
module.exports.enviarMensaje = enviarMensaje;
module.exports.cargarConversacion = cargarConversacion;
