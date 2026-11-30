// Lógica de las subastas: registrar pujas y adjudicar al terminar el plazo (RF5, RF6, RF7)
const db = require('../db/database');
const { HttpError } = require('./errores');
const productos = require('./productos');
const tr = require('./tiempoReal');

const fmt = (n) => n.toFixed(2).replace('.', ',') + ' €';

// Anti-sniping: una puja en los últimos 2 minutos alarga la subasta hasta 2 minutos
// desde ese momento, para que los demás tengan tiempo de responder (como en eBay o Catawiki).
const PRORROGA_MS = Number(process.env.PRORROGA_MS) || 2 * 60 * 1000;

// Registrar una puja. Se hace dentro de una transacción para que dos pujas
// simultáneas no puedan quedar con el mismo importe.
const registrarPuja = db.transaction((productoId, usuario, cantidad, avisarSiSupera) => {
  const p = productos.obtener(productoId);
  if (!p || p.situacion === 'eliminado') throw new HttpError(404, 'El anuncio no existe');
  if (p.tipo !== 'subasta') throw new HttpError(400, 'Este anuncio es de precio fijo, no admite pujas');
  if (p.situacion !== 'activo' || p.termina_en <= Date.now()) throw new HttpError(409, 'La subasta ya ha terminado');
  if (p.vendedor_id === usuario.id) throw new HttpError(403, 'No puedes pujar por tu propio anuncio');

  const minima = productos.pujaMinima(p);
  if (cantidad < minima) {
    throw new HttpError(409, `La puja mínima ahora es de ${fmt(minima)}`, { cantidad: `Mínimo ${fmt(minima)}`, minima });
  }

  const anterior = db.prepare('SELECT usuario_id, avisar FROM pujas WHERE producto_id = ? ORDER BY cantidad DESC, id DESC LIMIT 1').get(p.id);
  const ahora = Date.now();
  db.prepare('INSERT INTO pujas (producto_id, usuario_id, cantidad, avisar, creado_en) VALUES (?,?,?,?,?)')
    .run(p.id, usuario.id, cantidad, avisarSiSupera ? 1 : 0, ahora);
  const terminaEn = p.termina_en - ahora < PRORROGA_MS ? ahora + PRORROGA_MS : p.termina_en;
  db.prepare('UPDATE productos SET precio_actual = ?, termina_en = ? WHERE id = ?').run(cantidad, terminaEn, p.id);

  return { p, anterior, ahora, terminaEn };
});

function pujar(productoId, usuario, cantidad, avisarSiSupera) {
  const { p, anterior, ahora, terminaEn } = registrarPuja(productoId, usuario, cantidad, avisarSiSupera);
  const prorrogada = terminaEn !== p.termina_en;
  const numPujas = p.num_pujas + 1;
  const evento = {
    productoId: p.id,
    cantidad,
    usuario: productos.nombreCorto(usuario.nombre),
    usuarioId: usuario.id,
    numPujas,
    minima: Math.round((cantidad + 0.5) * 100) / 100,
    creado_en: ahora,
    termina_en: terminaEn,
    prorrogada,
  };
  // Tiempo real: a quien está viendo el producto y a las tarjetas de inicio/catálogo
  tr.emitir('producto:' + p.id, 'puja:nueva', evento);
  tr.emitirATodos('subasta:actualizada', { productoId: p.id, precio: cantidad, numPujas, terminaEn });

  // Avisos
  if (anterior && anterior.usuario_id !== usuario.id && anterior.avisar) {
    tr.avisar(anterior.usuario_id, `Han superado tu puja en «${p.titulo}»: ahora va por ${fmt(cantidad)}`, '/producto.html?id=' + p.id);
  }
  tr.avisar(p.vendedor_id, `Nueva puja de ${fmt(cantidad)} en tu anuncio «${p.titulo}»`, '/producto.html?id=' + p.id);
  return evento;
}

// Revisa las subastas vencidas y las adjudica al mayor postor (RF7)
function cerrarVencidas() {
  const vencidas = db.prepare(`SELECT id FROM productos WHERE tipo = 'subasta' AND situacion = 'activo' AND termina_en <= ?`).all(Date.now());
  for (const { id } of vencidas) {
    try {
      const resultado = db.transaction(() => {
        const p = productos.obtener(id);
        if (!p || p.situacion !== 'activo') return null;
        const ganadora = db.prepare(`SELECT b.usuario_id, b.cantidad FROM pujas b JOIN usuarios u ON u.id = b.usuario_id
          WHERE b.producto_id = ? AND u.bloqueado = 0 ORDER BY b.cantidad DESC, b.id ASC LIMIT 1`).get(id);
        if (ganadora) {
          db.prepare(`UPDATE productos SET situacion = 'vendido', comprador_id = ?, precio_actual = ? WHERE id = ?`).run(ganadora.usuario_id, ganadora.cantidad, id);
        } else {
          db.prepare(`UPDATE productos SET situacion = 'finalizado' WHERE id = ?`).run(id);
        }
        return { p, ganadora };
      })();
      if (!resultado) continue;
      const { p, ganadora } = resultado;
      const enlace = '/producto.html?id=' + id;
      if (ganadora) {
        tr.avisar(ganadora.usuario_id, `¡Has ganado la subasta «${p.titulo}» por ${fmt(ganadora.cantidad)}! Escribe al vendedor para quedar.`, enlace);
        tr.avisar(p.vendedor_id, `Tu subasta «${p.titulo}» ha terminado: vendida por ${fmt(ganadora.cantidad)}`, enlace);
      } else {
        tr.avisar(p.vendedor_id, `Tu subasta «${p.titulo}» ha terminado sin pujas`, enlace);
      }
      const datos = { productoId: id, situacion: ganadora ? 'vendido' : 'finalizado', precio: ganadora ? ganadora.cantidad : p.precio_actual };
      tr.emitir('producto:' + id, 'subasta:finalizada', datos);
      tr.emitirATodos('subasta:finalizada', datos);
    } catch (err) {
      console.error('[subastas] Error cerrando la subasta', id, err);
    }
  }
}

// Avisa a todos los que habían pujado en un anuncio que se ha retirado (por su dueño o la administración)
function avisarPujadoresRetirada(p) {
  const pujadores = db.prepare('SELECT DISTINCT usuario_id FROM pujas WHERE producto_id = ?').all(p.id);
  for (const { usuario_id: uid } of pujadores) {
    if (uid !== p.vendedor_id) tr.avisar(uid, `La subasta «${p.titulo}» en la que pujaste se ha retirado y ya no está disponible`, null);
  }
  tr.emitirATodos('producto:eliminado', { productoId: p.id });
}

// Al bloquear a un usuario se anulan sus pujas en subastas activas y se recalcula el precio,
// para que nadie gane (ni bloquee) una subasta con una cuenta expulsada.
const anularPujasDe = db.transaction((usuarioId) => {
  const afectadas = db.prepare(`SELECT DISTINCT b.producto_id AS id FROM pujas b JOIN productos p ON p.id = b.producto_id
    WHERE b.usuario_id = ? AND p.situacion = 'activo' AND p.tipo = 'subasta'`).all(usuarioId);
  const cambios = [];
  for (const { id } of afectadas) {
    db.prepare('DELETE FROM pujas WHERE producto_id = ? AND usuario_id = ?').run(id, usuarioId);
    const r = db.prepare('SELECT MAX(cantidad) AS max, COUNT(*) AS n FROM pujas WHERE producto_id = ?').get(id);
    const precio = r.n ? r.max : db.prepare('SELECT precio_salida FROM productos WHERE id = ?').get(id).precio_salida;
    db.prepare('UPDATE productos SET precio_actual = ? WHERE id = ?').run(precio, id);
    cambios.push({ productoId: id, precio, numPujas: r.n });
  }
  return cambios;
});

function anularPujasDeUsuario(usuarioId) {
  const cambios = anularPujasDe(usuarioId);
  for (const c of cambios) {
    tr.emitirATodos('subasta:actualizada', c);
    tr.emitir('producto:' + c.productoId, 'subasta:recalculada', c);
  }
  return cambios.length;
}

function iniciarCierreAutomatico(intervaloMs = 5000) {
  cerrarVencidas();
  return setInterval(cerrarVencidas, intervaloMs);
}

module.exports = { pujar, cerrarVencidas, iniciarCierreAutomatico, avisarPujadoresRetirada, anularPujasDeUsuario, PRORROGA_MS };
