// Perfil propio y público, mis anuncios/pujas/favoritos, valoraciones (RF9) y avisos
const express = require('express');
const db = require('../db/database');
const { HttpError } = require('../lib/errores');
const { requiereLogin } = require('../middleware/auth');
const v = require('../lib/validacion');
const productos = require('../lib/productos');
const { nombreCorto } = productos;
const tr = require('../lib/tiempoReal');

const router = express.Router();

// GET /api/usuarios/:id -> perfil público del vendedor
router.get('/usuarios/:id', (req, res) => {
  const u = db.prepare('SELECT id, nombre, grado, creado_en, bloqueado FROM usuarios WHERE id = ?').get(Number(req.params.id));
  if (!u || u.bloqueado) throw new HttpError(404, 'Usuario no encontrado');
  const anuncios = db.prepare(`${productos.SELECT_BASE} WHERE p.vendedor_id = ? AND p.situacion = 'activo' ORDER BY p.creado_en DESC`).all(u.id).map(productos.formatear);
  const valoraciones = db.prepare(`SELECT v.estrellas, v.comentario, v.creado_en, a.nombre AS autor FROM valoraciones v
    JOIN usuarios a ON a.id = v.autor_id WHERE v.valorado_id = ? ORDER BY v.creado_en DESC`).all(u.id)
    .map((x) => ({ ...x, autor: nombreCorto(x.autor) }));
  res.json({ id: u.id, nombre: nombreCorto(u.nombre), grado: u.grado, creado_en: u.creado_en, valoracion: productos.mediaValoraciones(u.id), anuncios, valoraciones });
});

// GET /api/yo/perfil -> todo lo de "Mi perfil" de una vez
router.get('/yo/perfil', requiereLogin, (req, res) => {
  const id = req.usuario.id;
  const anuncios = db.prepare(`${productos.SELECT_BASE} WHERE p.vendedor_id = ? AND p.situacion != 'eliminado' ORDER BY p.creado_en DESC`).all(id)
    .map((row) => {
      const p = productos.formatear(row);
      p.ya_valorado = !!db.prepare('SELECT 1 FROM valoraciones WHERE autor_id = ? AND producto_id = ?').get(id, p.id);
      return p;
    });
  const pujas = db.prepare(`${productos.SELECT_BASE.replace('FROM productos p', ', mp.mi_puja FROM productos p')}
      JOIN (SELECT producto_id, MAX(cantidad) AS mi_puja FROM pujas WHERE usuario_id = ? GROUP BY producto_id) mp ON mp.producto_id = p.id
      WHERE p.situacion != 'eliminado' ORDER BY p.termina_en DESC`).all(id)
    .map((row) => ({ ...productos.formatear(row), mi_puja: row.mi_puja, voy_ganando: row.precio_actual === row.mi_puja }));
  const compras = db.prepare(`${productos.SELECT_BASE} WHERE p.comprador_id = ? AND p.situacion = 'vendido' ORDER BY p.creado_en DESC`).all(id)
    .map((row) => {
      const p = productos.formatear(row);
      p.ya_valorado = !!db.prepare('SELECT 1 FROM valoraciones WHERE autor_id = ? AND producto_id = ?').get(id, p.id);
      return p;
    });
  const favoritos = db.prepare(`${productos.SELECT_BASE} JOIN favoritos f ON f.producto_id = p.id
      WHERE f.usuario_id = ? AND p.situacion != 'eliminado' ORDER BY f.creado_en DESC`).all(id).map(productos.formatear);
  const valoraciones = db.prepare(`SELECT v.estrellas, v.comentario, v.creado_en, a.nombre AS autor, p.titulo FROM valoraciones v
      JOIN usuarios a ON a.id = v.autor_id JOIN productos p ON p.id = v.producto_id WHERE v.valorado_id = ? ORDER BY v.creado_en DESC`).all(id)
    .map((x) => ({ ...x, autor: nombreCorto(x.autor) }));
  const avisos = db.prepare('SELECT id, texto, enlace, leido, creado_en FROM avisos WHERE usuario_id = ? ORDER BY creado_en DESC LIMIT 50').all(id);
  res.json({
    usuario: { ...req.usuario, valoracion: productos.mediaValoraciones(id) },
    anuncios, pujas, compras, favoritos, valoraciones, avisos,
  });
});

// PATCH /api/yo -> editar mis datos (nombre y grado)
router.patch('/yo', requiereLogin, (req, res) => {
  const nombre = typeof req.body.nombre === 'string' ? req.body.nombre.trim() : '';
  const grado = typeof req.body.grado === 'string' ? req.body.grado.trim() : '';
  const e = {};
  if (nombre.length < 3 || nombre.length > 60) e.nombre = 'El nombre debe tener entre 3 y 60 caracteres';
  if (!grado) e.grado = 'Selecciona tu grado';
  if (Object.keys(e).length) throw new HttpError(422, 'Revisa los datos del formulario', e);
  db.prepare('UPDATE usuarios SET nombre = ?, grado = ? WHERE id = ?').run(nombre, grado, req.usuario.id);
  res.json({ ok: true, nombre, grado });
});

// PATCH /api/yo/avisos -> marcar todos los avisos como leídos
router.patch('/yo/avisos', requiereLogin, (req, res) => {
  db.prepare('UPDATE avisos SET leido = 1 WHERE usuario_id = ?').run(req.usuario.id);
  res.status(204).end();
});

// POST /api/valoraciones -> valorar al otro tras una compraventa (RF9)
router.post('/valoraciones', requiereLogin, (req, res) => {
  const p = productos.obtener(Number(req.body.productoId));
  if (!p || p.situacion !== 'vendido') throw new HttpError(400, 'Solo se puede valorar tras una compraventa finalizada');
  const yo = req.usuario.id;
  let valorado;
  if (yo === p.vendedor_id) valorado = p.comprador_id;
  else if (yo === p.comprador_id) valorado = p.vendedor_id;
  else throw new HttpError(403, 'Solo el comprador y el vendedor pueden valorarse');
  const { estrellas, comentario } = v.validarValoracion(req.body);
  try {
    db.prepare('INSERT INTO valoraciones (autor_id, valorado_id, producto_id, estrellas, comentario, creado_en) VALUES (?,?,?,?,?,?)')
      .run(yo, valorado, p.id, estrellas, comentario, Date.now());
  } catch (err) {
    if (String(err.code).startsWith('SQLITE_CONSTRAINT')) throw new HttpError(409, 'Ya has valorado esta compraventa');
    throw err;
  }
  tr.avisar(valorado, `${nombreCorto(req.usuario.nombre)} te ha valorado con ${estrellas} ★ por «${p.titulo}»`, '/perfil.html');
  res.status(201).json({ ok: true });
});

module.exports = router;
