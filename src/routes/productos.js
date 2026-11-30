// Productos: catálogo, detalle, publicar, editar, borrar, pujar, comprar, favoritos y denuncias
const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const db = require('../db/database');
const { HttpError, asyncHandler } = require('../lib/errores');
const { requiereLogin } = require('../middleware/auth');
const v = require('../lib/validacion');
const productos = require('../lib/productos');
const { nombreCorto } = productos;
const subastas = require('../lib/subastas');
const tr = require('../lib/tiempoReal');
const { crearLimitador } = require('../lib/limitador');

// Antiabuso: 30 pujas y 10 anuncios nuevos por minuto y usuario son más que suficientes
const limitePujas = crearLimitador({ ventanaMs: 60 * 1000, max: 30, clave: (req) => 'puja|' + req.usuario.id, mensaje: 'Estás pujando demasiado rápido. Espera un momento.' });
const limitePublicar = crearLimitador({ ventanaMs: 60 * 1000, max: 10, clave: (req) => 'pub|' + req.usuario.id });

const router = express.Router();

// ---------- Subida de fotos (multer) ----------
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const TIPOS_IMAGEN = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
const subida = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${TIPOS_IMAGEN[file.mimetype]}`),
  }),
  limits: { fileSize: 2 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => {
    if (TIPOS_IMAGEN[file.mimetype]) cb(null, true);
    else cb(new HttpError(400, 'Solo se admiten imágenes JPG, PNG, WEBP o GIF'));
  },
});
const borrarSubidas = (files = []) => files.forEach((f) => fs.unlink(f.path, () => {}));

// El tipo MIME lo declara el navegador y se puede falsear: comprobamos la "firma"
// (primeros bytes) de cada archivo para asegurarnos de que de verdad es una imagen.
function esImagenReal(ruta) {
  const b = Buffer.alloc(12);
  const fd = fs.openSync(ruta, 'r');
  try { fs.readSync(fd, b, 0, 12, 0); } finally { fs.closeSync(fd); }
  return (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) // JPEG
    || b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) // PNG
    || b.toString('ascii', 0, 4) === 'GIF8' // GIF
    || (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'); // WEBP
}
function comprobarSubidas(files = []) {
  if (files.some((f) => !esImagenReal(f.path))) {
    borrarSubidas(files);
    throw new HttpError(400, 'Alguno de los archivos no es una imagen válida (JPG, PNG, WEBP o GIF)');
  }
}
// Borra del disco las fotos subidas que ya no usa ningún anuncio
function borrarFotosDelDisco(rutas) {
  rutas.filter((r) => r.startsWith('/uploads/'))
    .forEach((r) => fs.unlink(path.join(UPLOAD_DIR, path.basename(r)), () => {}));
}

const idsCategorias = () => db.prepare('SELECT id FROM categorias').all().map((c) => c.id);

function cargarProductoActivo(id) {
  const p = productos.obtener(Number(id));
  if (!p || p.situacion === 'eliminado') throw new HttpError(404, 'El anuncio no existe o ha sido eliminado');
  return p;
}

// ---------- GET /api/categorias ----------
router.get('/categorias', (_req, res) => {
  res.json(db.prepare(`SELECT c.id, c.nombre, c.slug,
      (SELECT COUNT(*) FROM productos p WHERE p.categoria_id = c.id AND p.situacion = 'activo') AS total
    FROM categorias c ORDER BY c.id`).all());
});

// ---------- GET /api/productos (catálogo con búsqueda, filtros, orden y paginación) ----------
router.get('/productos', (req, res) => {
  const where = [`p.situacion = 'activo'`];
  const params = {};
  const q = String(req.query.q || '').trim();
  if (q) { where.push("(p.titulo LIKE @q ESCAPE '\\' OR p.descripcion LIKE @q ESCAPE '\\')"); params.q = `%${v.escaparLike(q)}%`; }

  const cats = String(req.query.categoria || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (cats.length) {
    where.push(`c.slug IN (${cats.map((_, i) => '@cat' + i).join(',')})`);
    cats.forEach((c, i) => { params['cat' + i] = c; });
  }
  if (v.TIPOS.includes(req.query.tipo)) { where.push('p.tipo = @tipo'); params.tipo = req.query.tipo; }
  if (v.ESTADOS.includes(req.query.estado)) { where.push('p.estado = @estado'); params.estado = req.query.estado; }
  const min = Number(req.query.min); const max = Number(req.query.max);
  if (req.query.min && Number.isFinite(min)) { where.push('p.precio_actual >= @min'); params.min = min; }
  if (req.query.max && Number.isFinite(max)) { where.push('p.precio_actual <= @max'); params.max = max; }

  const ordenes = {
    terminan: `CASE WHEN p.tipo = 'subasta' THEN 0 ELSE 1 END, p.termina_en ASC, p.creado_en DESC`,
    recientes: 'p.creado_en DESC',
    'precio-asc': 'p.precio_actual ASC',
    'precio-desc': 'p.precio_actual DESC',
  };
  const orden = ordenes[req.query.orden] || ordenes.recientes;
  const porPagina = Math.min(Math.max(parseInt(req.query.porPagina, 10) || 9, 1), 48);
  const pagina = Math.max(parseInt(req.query.pagina, 10) || 1, 1);

  const sqlWhere = ' WHERE ' + where.join(' AND ');
  const total = db.prepare(`SELECT COUNT(*) AS n FROM productos p LEFT JOIN categorias c ON c.id = p.categoria_id ${sqlWhere}`).get(params).n;
  const filas = db.prepare(`${productos.SELECT_BASE} ${sqlWhere} ORDER BY ${orden} LIMIT ${porPagina} OFFSET ${(pagina - 1) * porPagina}`).all(params);
  res.json({ total, pagina, paginas: Math.max(Math.ceil(total / porPagina), 1), productos: filas.map(productos.formatear) });
});

// ---------- GET /api/productos/:id (detalle) ----------
router.get('/productos/:id', (req, res) => {
  const p = cargarProductoActivo(req.params.id);
  const imagenes = db.prepare('SELECT ruta FROM imagenes WHERE producto_id = ? ORDER BY orden').all(p.id).map((i) => i.ruta);
  const pujas = db.prepare(`SELECT b.cantidad, b.creado_en, u.nombre FROM pujas b JOIN usuarios u ON u.id = b.usuario_id
    WHERE b.producto_id = ? ORDER BY b.cantidad DESC LIMIT 20`).all(p.id)
    .map((b) => ({ cantidad: b.cantidad, creado_en: b.creado_en, usuario: nombreCorto(b.nombre) }));
  const vendedor = db.prepare('SELECT id, nombre, grado FROM usuarios WHERE id = ?').get(p.vendedor_id);
  const yo = req.usuario;
  const out = productos.formatear(p);
  out.imagenes = imagenes.length ? imagenes : [out.imagen];
  out.pujas = pujas;
  out.puja_minima = productos.pujaMinima(p);
  out.vendedor = { ...vendedor, nombre: nombreCorto(vendedor.nombre), valoracion: productos.mediaValoraciones(vendedor.id) };
  out.es_mio = !!yo && yo.id === p.vendedor_id;
  out.es_favorito = !!yo && !!db.prepare('SELECT 1 FROM favoritos WHERE usuario_id = ? AND producto_id = ?').get(yo.id, p.id);
  out.voy_ganando = !!yo && pujas.length > 0 && db.prepare('SELECT usuario_id FROM pujas WHERE producto_id = ? ORDER BY cantidad DESC LIMIT 1').get(p.id).usuario_id === yo.id;
  out.lo_compre = !!yo && p.comprador_id === yo.id;
  res.json(out);
});

// ---------- POST /api/productos (publicar, RF3 + RF4) ----------
router.post('/productos', requiereLogin, limitePublicar, subida.array('fotos', 5), asyncHandler((req, res) => {
  comprobarSubidas(req.files);
  let d;
  try {
    d = v.validarProducto(req.body, { categoriasValidas: idsCategorias() });
  } catch (err) { borrarSubidas(req.files); throw err; }
  const ahora = Date.now();
  const id = db.transaction(() => {
    const info = db.prepare(`INSERT INTO productos (vendedor_id, categoria_id, titulo, descripcion, estado, tipo, precio_salida, precio_actual, termina_en, creado_en)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(req.usuario.id, d.categoria_id, d.titulo, d.descripcion, d.estado, d.tipo, d.precio_salida, d.precio_salida, d.termina_en, ahora);
    (req.files || []).forEach((f, i) => db.prepare('INSERT INTO imagenes (producto_id, ruta, orden) VALUES (?,?,?)')
      .run(info.lastInsertRowid, '/uploads/' + f.filename, i));
    return info.lastInsertRowid;
  })();
  const p = productos.formatear(productos.obtener(id));
  tr.emitirATodos('producto:nuevo', p);
  res.status(201).location('/api/productos/' + id).json(p);
}));

// ---------- PUT /api/productos/:id (editar el anuncio propio) ----------
router.put('/productos/:id', requiereLogin, subida.array('fotos', 5), asyncHandler((req, res) => {
  let p;
  try {
    p = cargarProductoActivo(req.params.id);
    if (p.vendedor_id !== req.usuario.id) throw new HttpError(403, 'Solo puedes editar tus propios anuncios');
    if (p.situacion !== 'activo') throw new HttpError(409, 'No se puede editar un anuncio que ya ha terminado');
    if (p.num_pujas > 0) throw new HttpError(409, 'No se puede editar una subasta que ya tiene pujas');
  } catch (err) { borrarSubidas(req.files); throw err; }
  comprobarSubidas(req.files);
  let d;
  try { d = v.validarProducto(req.body, { categoriasValidas: idsCategorias(), edicion: true }); } catch (err) { borrarSubidas(req.files); throw err; }
  const fotosAntiguas = req.files && req.files.length
    ? db.prepare('SELECT ruta FROM imagenes WHERE producto_id = ?').all(p.id).map((i) => i.ruta) : [];
  db.transaction(() => {
    db.prepare(`UPDATE productos SET categoria_id=?, titulo=?, descripcion=?, estado=?, tipo=?, precio_salida=?, precio_actual=?, termina_en=? WHERE id=?`)
      .run(d.categoria_id, d.titulo, d.descripcion, d.estado, d.tipo, d.precio_salida, d.precio_salida, d.termina_en, p.id);
    if (req.files && req.files.length) {
      db.prepare('DELETE FROM imagenes WHERE producto_id = ?').run(p.id);
      req.files.forEach((f, i) => db.prepare('INSERT INTO imagenes (producto_id, ruta, orden) VALUES (?,?,?)').run(p.id, '/uploads/' + f.filename, i));
    }
  })();
  borrarFotosDelDisco(fotosAntiguas);
  res.json(productos.formatear(productos.obtener(p.id)));
}));

// ---------- DELETE /api/productos/:id (el dueño o un admin) ----------
router.delete('/productos/:id', requiereLogin, (req, res) => {
  const p = cargarProductoActivo(req.params.id);
  const esAdmin = req.usuario.rol === 'admin';
  if (p.vendedor_id !== req.usuario.id && !esAdmin) throw new HttpError(403, 'Solo puedes eliminar tus propios anuncios');
  if (p.situacion === 'vendido' && !esAdmin) throw new HttpError(409, 'No puedes eliminar un anuncio ya vendido');
  db.prepare(`UPDATE productos SET situacion = 'eliminado' WHERE id = ?`).run(p.id);
  if (esAdmin && p.vendedor_id !== req.usuario.id) {
    tr.avisar(p.vendedor_id, `La administración ha retirado tu anuncio «${p.titulo}» por incumplir las normas`, null);
  }
  subastas.avisarPujadoresRetirada(p); // también emite 'producto:eliminado'
  res.status(204).end();
});

// ---------- POST /api/productos/:id/pujas (RF5, en tiempo real RF6) ----------
router.post('/productos/:id/pujas', requiereLogin, limitePujas, (req, res) => {
  const { cantidad, avisar } = v.validarPuja(req.body);
  const evento = subastas.pujar(Number(req.params.id), req.usuario, cantidad, avisar);
  res.status(201).json(evento);
});

// ---------- POST /api/productos/:id/compra (precio fijo) ----------
router.post('/productos/:id/compra', requiereLogin, (req, res) => {
  const resultado = db.transaction(() => {
    const p = cargarProductoActivo(req.params.id);
    if (p.tipo !== 'fijo') throw new HttpError(400, 'Este anuncio es una subasta: tienes que pujar');
    if (p.situacion !== 'activo') throw new HttpError(409, 'Este producto ya no está disponible');
    if (p.vendedor_id === req.usuario.id) throw new HttpError(403, 'No puedes comprar tu propio anuncio');
    db.prepare(`UPDATE productos SET situacion = 'vendido', comprador_id = ? WHERE id = ?`).run(req.usuario.id, p.id);
    return p;
  })();
  tr.avisar(resultado.vendedor_id, `${nombreCorto(req.usuario.nombre)} ha comprado tu anuncio «${resultado.titulo}». Escríbele para quedar.`, '/producto.html?id=' + resultado.id);
  tr.emitirATodos('subasta:finalizada', { productoId: resultado.id, situacion: 'vendido', precio: resultado.precio_actual });
  res.status(201).json({ ok: true, productoId: resultado.id });
});

// ---------- Favoritos (RF10) ----------
router.post('/productos/:id/favorito', requiereLogin, (req, res) => {
  const p = cargarProductoActivo(req.params.id);
  db.prepare('INSERT OR IGNORE INTO favoritos (usuario_id, producto_id, creado_en) VALUES (?,?,?)').run(req.usuario.id, p.id, Date.now());
  res.status(201).json({ favorito: true });
});
router.delete('/productos/:id/favorito', requiereLogin, (req, res) => {
  db.prepare('DELETE FROM favoritos WHERE usuario_id = ? AND producto_id = ?').run(req.usuario.id, Number(req.params.id));
  res.status(204).end();
});

// ---------- Denunciar anuncio (RF11) ----------
router.post('/productos/:id/denuncias', requiereLogin, (req, res) => {
  const p = cargarProductoActivo(req.params.id);
  if (p.vendedor_id === req.usuario.id) throw new HttpError(400, 'No puedes denunciar tu propio anuncio');
  const { motivo } = v.validarDenuncia(req.body);
  const ya = db.prepare(`SELECT 1 FROM denuncias WHERE producto_id = ? AND denunciante_id = ? AND situacion = 'pendiente'`).get(p.id, req.usuario.id);
  if (ya) throw new HttpError(409, 'Ya has denunciado este anuncio; la administración lo está revisando');
  db.prepare('INSERT INTO denuncias (producto_id, denunciante_id, motivo, creado_en) VALUES (?,?,?,?)').run(p.id, req.usuario.id, motivo, Date.now());
  tr.emitir('admins', 'denuncia:nueva', { productoId: p.id, titulo: p.titulo });
  res.status(201).json({ ok: true });
});

module.exports = router;
