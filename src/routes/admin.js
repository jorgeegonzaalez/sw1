// Panel de administración (RF12): resumen, denuncias, moderar anuncios, usuarios y categorías
const express = require('express');
const db = require('../db/database');
const { HttpError } = require('../lib/errores');
const { requiereAdmin } = require('../middleware/auth');
const productos = require('../lib/productos');
const subastas = require('../lib/subastas');
const tr = require('../lib/tiempoReal');
const { escaparLike } = require('../lib/validacion');
const { cerrarSesionesDe } = require('../lib/sesiones');

const router = express.Router();
router.use(requiereAdmin);

const slugify = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

router.get('/resumen', (_req, res) => {
  const n = (sql) => db.prepare(sql).get().n;
  res.json({
    usuarios: n('SELECT COUNT(*) AS n FROM usuarios'),
    anuncios: n(`SELECT COUNT(*) AS n FROM productos WHERE situacion = 'activo'`),
    subastas: n(`SELECT COUNT(*) AS n FROM productos WHERE situacion = 'activo' AND tipo = 'subasta'`),
    denuncias: n(`SELECT COUNT(*) AS n FROM denuncias WHERE situacion = 'pendiente'`),
    vendidos: n(`SELECT COUNT(*) AS n FROM productos WHERE situacion = 'vendido'`),
    contactos: n('SELECT COUNT(*) AS n FROM contactos'),
  });
});

router.get('/denuncias', (req, res) => {
  const situacion = ['pendiente', 'resuelta', 'descartada'].includes(req.query.situacion) ? req.query.situacion : 'pendiente';
  res.json(db.prepare(`SELECT d.id, d.motivo, d.situacion, d.creado_en, p.id AS producto_id, p.titulo, p.situacion AS producto_situacion,
      p.vendedor_id, v.nombre AS vendedor, u.nombre AS denunciante
    FROM denuncias d JOIN productos p ON p.id = d.producto_id JOIN usuarios u ON u.id = d.denunciante_id JOIN usuarios v ON v.id = p.vendedor_id
    WHERE d.situacion = ? ORDER BY d.creado_en DESC`).all(situacion));
});

// PATCH /api/admin/denuncias/:id { situacion: 'resuelta' | 'descartada' }
router.patch('/denuncias/:id', (req, res) => {
  const { situacion } = req.body;
  if (!['resuelta', 'descartada'].includes(situacion)) throw new HttpError(422, 'Situación no válida');
  const info = db.prepare('UPDATE denuncias SET situacion = ? WHERE id = ?').run(situacion, Number(req.params.id));
  if (!info.changes) throw new HttpError(404, 'La denuncia no existe');
  res.json({ ok: true });
});

router.get('/productos', (req, res) => {
  const q = String(req.query.q || '').trim();
  const filas = db.prepare(`${productos.SELECT_BASE} WHERE p.situacion != 'eliminado' ${q ? "AND (p.titulo LIKE @q ESCAPE '\\' OR u.nombre LIKE @q ESCAPE '\\')" : ''}
    ORDER BY p.creado_en DESC LIMIT 200`).all(q ? { q: `%${escaparLike(q)}%` } : {});
  res.json(filas.map(productos.formatear));
});

router.get('/usuarios', (req, res) => {
  const q = String(req.query.q || '').trim();
  res.json(db.prepare(`SELECT u.id, u.nombre, u.email, u.grado, u.rol, u.bloqueado, u.creado_en,
      (SELECT COUNT(*) FROM productos p WHERE p.vendedor_id = u.id AND p.situacion = 'activo') AS anuncios
    FROM usuarios u ${q ? "WHERE u.nombre LIKE @q ESCAPE '\\' OR u.email LIKE @q ESCAPE '\\'" : ''} ORDER BY u.creado_en DESC`).all(q ? { q: `%${escaparLike(q)}%` } : {}));
});

// PATCH /api/admin/usuarios/:id { bloqueado: true|false }
router.patch('/usuarios/:id', (req, res) => {
  const id = Number(req.params.id);
  if (id === req.usuario.id) throw new HttpError(400, 'No puedes bloquearte a ti mismo');
  const u = db.prepare('SELECT id, rol FROM usuarios WHERE id = ?').get(id);
  if (!u) throw new HttpError(404, 'El usuario no existe');
  if (u.rol === 'admin') throw new HttpError(403, 'No se puede bloquear a otro administrador');
  const bloqueado = req.body.bloqueado ? 1 : 0;
  db.prepare('UPDATE usuarios SET bloqueado = ? WHERE id = ?').run(bloqueado, id);
  if (bloqueado) {
    // Se retiran sus anuncios activos (avisando a quien había pujado), se anulan sus pujas,
    // se cierran todas sus sesiones y se desconectan sus sockets abiertos
    const anuncios = db.prepare(`SELECT id, titulo, vendedor_id FROM productos WHERE vendedor_id = ? AND situacion = 'activo'`).all(id);
    db.prepare(`UPDATE productos SET situacion = 'eliminado' WHERE vendedor_id = ? AND situacion = 'activo'`).run(id);
    anuncios.forEach(subastas.avisarPujadoresRetirada);
    subastas.anularPujasDeUsuario(id);
    cerrarSesionesDe(id);
    tr.emitir('usuario:' + id, 'sesion:bloqueada', {});
    const io = tr.getIO();
    if (io) setTimeout(() => io.in('usuario:' + id).disconnectSockets(true), 300); // deja llegar el aviso antes de cortar
    tr.emitirATodos('catalogo:cambios', {});
  }
  res.json({ ok: true, bloqueado: !!bloqueado });
});

router.get('/categorias', (_req, res) => {
  res.json(db.prepare(`SELECT c.id, c.nombre, c.slug, (SELECT COUNT(*) FROM productos p WHERE p.categoria_id = c.id AND p.situacion != 'eliminado') AS productos
    FROM categorias c ORDER BY c.id`).all());
});

router.post('/categorias', (req, res) => {
  const nombre = typeof req.body.nombre === 'string' ? req.body.nombre.trim() : '';
  if (nombre.length < 3 || nombre.length > 30) throw new HttpError(422, 'El nombre debe tener entre 3 y 30 caracteres', { nombre: 'Entre 3 y 30 caracteres' });
  const slug = slugify(nombre);
  if (db.prepare('SELECT 1 FROM categorias WHERE slug = ? OR nombre = ?').get(slug, nombre)) throw new HttpError(409, 'Esa categoría ya existe');
  const info = db.prepare('INSERT INTO categorias (nombre, slug) VALUES (?,?)').run(nombre, slug);
  res.status(201).json({ id: info.lastInsertRowid, nombre, slug });
});

router.put('/categorias/:id', (req, res) => {
  const nombre = typeof req.body.nombre === 'string' ? req.body.nombre.trim() : '';
  if (nombre.length < 3 || nombre.length > 30) throw new HttpError(422, 'El nombre debe tener entre 3 y 30 caracteres');
  const info = db.prepare('UPDATE categorias SET nombre = ? WHERE id = ?').run(nombre, Number(req.params.id));
  if (!info.changes) throw new HttpError(404, 'La categoría no existe');
  res.json({ ok: true });
});

router.delete('/categorias/:id', (req, res) => {
  const id = Number(req.params.id);
  const enUso = db.prepare(`SELECT COUNT(*) AS n FROM productos WHERE categoria_id = ? AND situacion = 'activo'`).get(id).n;
  if (enUso) throw new HttpError(409, `No se puede borrar: hay ${enUso} anuncio(s) activos en esta categoría`);
  const info = db.prepare('DELETE FROM categorias WHERE id = ?').run(id);
  if (!info.changes) throw new HttpError(404, 'La categoría no existe');
  res.status(204).end();
});

router.get('/contactos', (_req, res) => {
  res.json(db.prepare('SELECT * FROM contactos ORDER BY creado_en DESC LIMIT 100').all());
});

module.exports = router;
