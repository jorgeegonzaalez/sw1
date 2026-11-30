// Consultas y formato de productos que se reutilizan en varias rutas
const db = require('../db/database');

const SELECT_BASE = `
  SELECT p.*, c.nombre AS categoria, c.slug AS categoria_slug,
         u.nombre AS vendedor_nombre,
         (SELECT COUNT(*) FROM pujas b WHERE b.producto_id = p.id) AS num_pujas,
         (SELECT ruta FROM imagenes i WHERE i.producto_id = p.id ORDER BY orden LIMIT 1) AS imagen
  FROM productos p
  LEFT JOIN categorias c ON c.id = p.categoria_id
  JOIN usuarios u ON u.id = p.vendedor_id`;

// "Lucía Martín" -> "Lucía M." (no mostramos apellidos completos a otros usuarios)
function nombreCorto(n) {
  const [a, b] = String(n || '').split(' ');
  return b ? `${a} ${b[0]}.` : a;
}

// Imagen de la categoría; las categorías creadas desde el panel no tienen icono propio
const DIR_ICONOS = require('path').join(__dirname, '..', 'public', 'img', 'categorias');
function imagenPorDefecto(slug) {
  const nombre = slug && require('fs').existsSync(require('path').join(DIR_ICONOS, slug + '.svg')) ? slug : 'otros';
  return '/img/categorias/' + nombre + '.svg';
}

// Convierte una fila de la BD en el objeto que se envía al front
function formatear(p) {
  if (!p) return null;
  return {
    id: p.id,
    titulo: p.titulo,
    descripcion: p.descripcion,
    categoria_id: p.categoria_id,
    categoria: p.categoria,
    categoria_slug: p.categoria_slug,
    estado: p.estado,
    tipo: p.tipo,
    precio_salida: p.precio_salida,
    precio_actual: p.precio_actual,
    termina_en: p.termina_en,
    situacion: p.situacion,
    num_pujas: p.num_pujas,
    imagen: p.imagen || imagenPorDefecto(p.categoria_slug),
    vendedor: { id: p.vendedor_id, nombre: nombreCorto(p.vendedor_nombre) },
    comprador_id: p.comprador_id,
    creado_en: p.creado_en,
  };
}

function obtener(id) {
  return db.prepare(SELECT_BASE + ' WHERE p.id = ?').get(id);
}

// Puja mínima que se acepta ahora mismo: precio de salida si no hay pujas,
// o la puja más alta + 0,50 € si ya hay alguna
function pujaMinima(p) {
  return p.num_pujas > 0 ? Math.round((p.precio_actual + 0.5) * 100) / 100 : p.precio_salida;
}

function mediaValoraciones(usuarioId) {
  return db.prepare('SELECT ROUND(AVG(estrellas),1) AS media, COUNT(*) AS total FROM valoraciones WHERE valorado_id = ?')
    .get(usuarioId);
}

module.exports = { nombreCorto, SELECT_BASE, formatear, obtener, pujaMinima, mediaValoraciones, imagenPorDefecto };
