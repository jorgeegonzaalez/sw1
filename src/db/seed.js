// Datos de demostración. Se cargan automáticamente si la BD está vacía.
// `npm run reset` borra todo y vuelve a cargarlos (útil justo antes de la demo,
// porque las fechas de fin de las subastas se calculan a partir de "ahora").
const bcrypt = require('bcryptjs');
const db = require('./database');

const MIN = 60 * 1000;
const H = 60 * MIN;
const D = 24 * H;

function sembrar() {
  const ahora = Date.now();
  const hashDemo = bcrypt.hashSync('Demo1234', 10);
  const hashAdmin = bcrypt.hashSync('Admin1234', 10);

  const insUsuario = db.prepare('INSERT INTO usuarios (nombre, email, password_hash, grado, rol, creado_en) VALUES (?,?,?,?,?,?)');
  const u = {};
  [
    ['admin', 'Administración PujaCampus', 'admin@usp.ceu.es', 'Personal CEU', 'admin', hashAdmin, 90],
    ['alejandra', 'Alejandra Vázquez', 'alejandra.vazquez@usp.ceu.es', 'Ingeniería Informática + ADE', 'usuario', hashDemo, 80],
    ['lucia', 'Lucía Martín', 'lucia.martin@usp.ceu.es', 'Ingeniería Biomédica', 'usuario', hashDemo, 75],
    ['pablo', 'Pablo Ruiz', 'pablo.ruiz@usp.ceu.es', 'Ingeniería de Sistemas de Información', 'usuario', hashDemo, 70],
    ['marta', 'Marta García', 'marta.garcia@usp.ceu.es', 'Farmacia', 'usuario', hashDemo, 60],
    ['javier', 'Javier Sanz', 'javier.sanz@usp.ceu.es', 'Ingeniería de Sistemas de Información', 'usuario', hashDemo, 50],
    ['carlos', 'Carlos Pérez', 'carlos.perez@usp.ceu.es', 'ADE', 'usuario', hashDemo, 5],
  ].forEach(([k, nombre, email, grado, rol, hash, hace]) => {
    u[k] = insUsuario.run(nombre, email, hash, grado, rol, ahora - hace * D).lastInsertRowid;
  });

  const cat = {};
  [['Libros', 'libros'], ['Calculadoras', 'calculadoras'], ['Laboratorio', 'laboratorio'], ['Electrónica', 'electronica'], ['Apuntes', 'apuntes'], ['Otros', 'otros']]
    .forEach(([nombre, slug]) => { cat[slug] = db.prepare('INSERT INTO categorias (nombre, slug) VALUES (?,?)').run(nombre, slug).lastInsertRowid; });

  const insProd = db.prepare(`INSERT INTO productos (vendedor_id, categoria_id, titulo, descripcion, estado, tipo, precio_salida, precio_actual, termina_en, situacion, comprador_id, creado_en)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
  const insPuja = db.prepare('INSERT INTO pujas (producto_id, usuario_id, cantidad, avisar, creado_en) VALUES (?,?,?,?,?)');

  // Crea un producto y, si es subasta, su historial de pujas [usuario, cantidad, haceMinutos]
  function producto({ vendedor, categoria, titulo, descripcion, estado, tipo, salida, terminaEn, haceH, pujas = [], situacion = 'activo', comprador = null }) {
    const actual = pujas.length ? pujas[pujas.length - 1][1] : salida;
    const id = insProd.run(u[vendedor], cat[categoria], titulo, descripcion, estado, tipo, salida, actual,
      tipo === 'subasta' ? terminaEn : null, situacion, comprador ? u[comprador] : null, ahora - haceH * H).lastInsertRowid;
    pujas.forEach(([quien, cantidad, haceMin, avisar]) => insPuja.run(id, u[quien], cantidad, avisar ? 1 : 0, ahora - haceMin * MIN));
    return id;
  }

  const p = {};
  p.casio = producto({ vendedor: 'lucia', categoria: 'calculadoras', titulo: 'Calculadora Casio fx-991SP X', estado: 'como-nuevo', tipo: 'subasta', salida: 12, terminaEn: ahora + 45 * MIN + 10 * 1000, haceH: 30,
    descripcion: 'Calculadora científica Casio fx-991SP X Iberia, permitida en los exámenes de Cálculo y Estadística. La compré en septiembre y apenas la he usado. Incluye tapa y pilas nuevas. Entrega en la biblioteca de Montepríncipe.',
    pujas: [['pablo', 12, 300, true], ['javier', 13.5, 240], ['pablo', 14, 200, true], ['alejandra', 15.5, 20], ['pablo', 16, 18, true], ['javier', 17, 6], ['pablo', 18, 1, true]] });
  p.larson = producto({ vendedor: 'pablo', categoria: 'libros', titulo: 'Cálculo I - Larson (10ª edición)', estado: 'buen-estado', tipo: 'subasta', salida: 15, terminaEn: ahora + 2 * H + 14 * MIN, haceH: 50,
    descripcion: 'Libro de Cálculo de Larson y Edwards, volumen 1, décima edición. Tiene algunas páginas subrayadas a lápiz pero está completo y en buen estado. Ideal para Cálculo I de primero.',
    pujas: [['marta', 15, 900], ['alejandra', 18, 600, true], ['lucia', 20, 300], ['alejandra', 22, 120, true], ['lucia', 25, 40]] });
  p.bata = producto({ vendedor: 'marta', categoria: 'laboratorio', titulo: 'Bata de laboratorio talla M', estado: 'buen-estado', tipo: 'subasta', salida: 5, terminaEn: ahora + 5 * H + 2 * MIN, haceH: 20,
    descripcion: 'Bata blanca de algodón, talla M, con el escudo de la universidad. Lavada y planchada. Perfecta para las prácticas de Química y Biología.',
    pujas: [['lucia', 5, 500], ['javier', 6, 400], ['lucia', 8, 90]] });
  p.arduino = producto({ vendedor: 'javier', categoria: 'electronica', titulo: 'Kit de Arduino Uno + sensores', estado: 'como-nuevo', tipo: 'subasta', salida: 20, terminaEn: ahora + 1 * D + 3 * H, haceH: 12,
    descripcion: 'Kit de iniciación con placa Arduino Uno R3, protoboard, cables, LEDs, resistencias, sensor de ultrasonidos, servo y pantalla LCD. Usado solo para una práctica de Sistemas Digitales.',
    pujas: [['pablo', 20, 600], ['alejandra', 24, 400], ['pablo', 27, 200], ['alejandra', 30, 60, true]] });
  p.ti84 = producto({ vendedor: 'pablo', categoria: 'calculadoras', titulo: 'Calculadora gráfica TI-84 Plus CE', estado: 'buen-estado', tipo: 'subasta', salida: 40, terminaEn: ahora + 6 * H + 30 * MIN, haceH: 26,
    descripcion: 'Calculadora gráfica Texas Instruments TI-84 Plus CE con pantalla a color y cable de carga. Funciona perfectamente; tiene un pequeño arañazo en la tapa.',
    pujas: [['marta', 40, 1000], ['javier', 45, 800], ['marta', 50, 500], ['lucia', 52, 300]] });
  p.gafas = producto({ vendedor: 'marta', categoria: 'laboratorio', titulo: 'Gafas de protección de laboratorio', estado: 'nuevo', tipo: 'subasta', salida: 3, terminaEn: ahora + 3 * D, haceH: 6,
    descripcion: 'Gafas de seguridad homologadas, antivaho, sin estrenar (me compré dos por error). Se pueden usar encima de gafas graduadas.',
    pujas: [['alejandra', 4, 180], ['lucia', 5, 90]] });
  p.silber = producto({ vendedor: 'alejandra', categoria: 'libros', titulo: 'Fundamentos de bases de datos - Silberschatz', estado: 'como-nuevo', tipo: 'subasta', salida: 20, terminaEn: ahora + 2 * D + 5 * H, haceH: 3,
    descripcion: 'Sexta edición del Silberschatz, la bibliografía básica de Bases de Datos. Sin subrayar, como nuevo. Puedo darlo en el edificio de Montepríncipe entre clases.' });
  p.raspi = producto({ vendedor: 'javier', categoria: 'electronica', titulo: 'Raspberry Pi 4 (2 GB) con carcasa', estado: 'buen-estado', tipo: 'subasta', salida: 25, terminaEn: ahora + 4 * D, haceH: 8,
    descripcion: 'Raspberry Pi 4 modelo B de 2 GB con carcasa oficial, disipadores y tarjeta microSD de 32 GB con Raspberry Pi OS instalado. Ideal para el TFG o proyectos de Redes.',
    pujas: [['pablo', 25, 120]] });
  p.subrayadores = producto({ vendedor: 'lucia', categoria: 'otros', titulo: 'Pack de 12 subrayadores pastel', estado: 'nuevo', tipo: 'subasta', salida: 2, terminaEn: ahora + 8 * MIN, haceH: 1,
    descripcion: 'Pack de 12 subrayadores de colores pastel, sin abrir. Subasta corta: ¡termina en unos minutos!',
    pujas: [['marta', 2, 30], ['alejandra', 2.5, 10]] });

  // Precio fijo
  p.fisica = producto({ vendedor: 'alejandra', categoria: 'apuntes', titulo: 'Apuntes Física II (completos)', estado: 'buen-estado', tipo: 'fijo', salida: 10, haceH: 2,
    descripcion: 'Apuntes de Física II pasados a limpio, con todos los temas (electromagnetismo, ondas y óptica) y los exámenes de los dos últimos años resueltos. En PDF impreso y encuadernado.' });
  p.mankiw = producto({ vendedor: 'lucia', categoria: 'libros', titulo: 'Principios de Economía - Mankiw', estado: 'buen-estado', tipo: 'fijo', salida: 15, haceH: 5,
    descripcion: 'Libro de Principios de Economía de N. Gregory Mankiw, séptima edición. Lo usé en Introducción a la Economía de primero de ADE. Algún subrayado con fluorescente.' });
  p.regla = producto({ vendedor: 'pablo', categoria: 'otros', titulo: 'Regla, escuadra, cartabón y compás', estado: 'buen-estado', tipo: 'fijo', salida: 6, haceH: 26,
    descripcion: 'Juego completo de dibujo técnico: regla de 30 cm, escuadra, cartabón y compás de precisión con estuche. Para Expresión Gráfica.' });
  p.estadistica = producto({ vendedor: 'marta', categoria: 'apuntes', titulo: 'Apuntes Estadística Empresarial', estado: 'como-nuevo', tipo: 'fijo', salida: 8, haceH: 30,
    descripcion: 'Resúmenes de Estadística Empresarial I con fórmulas, tablas y 40 ejercicios resueltos paso a paso. Me sirvieron para sacar un 9.' });
  p.raton = producto({ vendedor: 'javier', categoria: 'electronica', titulo: 'Ratón inalámbrico Logitech M185', estado: 'como-nuevo', tipo: 'fijo', salida: 9, haceH: 40,
    descripcion: 'Ratón inalámbrico Logitech M185 con su receptor USB. Funciona perfectamente, lo vendo porque me han regalado otro.' });
  p.bici = producto({ vendedor: 'javier', categoria: 'otros', titulo: 'Bicicleta de paseo', estado: 'usado', tipo: 'fijo', salida: 60, haceH: 70,
    descripcion: 'Bicicleta de paseo de aluminio con cesta y candado. Tiene algo de uso pero está revisada. Ideal para moverse por el campus.' });
  p.iphone = producto({ vendedor: 'carlos', categoria: 'electronica', titulo: 'iPhone 15 a 20 € (urge)', estado: 'nuevo', tipo: 'fijo', salida: 20, haceH: 40,
    descripcion: 'Vendo iPhone 15 nuevo a 20 euros, pago por adelantado por transferencia, sin entrega en mano. Escríbeme por fuera de la web.' });
  p.apuntesCopiados = producto({ vendedor: 'carlos', categoria: 'apuntes', titulo: 'Apuntes de todas las asignaturas', estado: 'nuevo', tipo: 'fijo', salida: 5, haceH: 60,
    descripcion: 'Pack con los exámenes oficiales de este año de todas las asignaturas, sacados del campus virtual de los profesores.' });

  // Ya vendidos (para "Mi perfil" y valoraciones)
  p.fx82 = producto({ vendedor: 'alejandra', categoria: 'calculadoras', titulo: 'Calculadora Casio fx-82SP X', estado: 'buen-estado', tipo: 'subasta', salida: 5, terminaEn: ahora - 3 * D, haceH: 24 * 8,
    descripcion: 'Calculadora científica básica, válida para Bachillerato y primer curso. Vendida.', situacion: 'vendido', comprador: 'pablo',
    pujas: [['pablo', 5, 60 * 24 * 6], ['marta', 6, 60 * 24 * 5], ['pablo', 8, 60 * 24 * 4]] });
  p.quimica = producto({ vendedor: 'lucia', categoria: 'libros', titulo: 'Química General - Petrucci', estado: 'buen-estado', tipo: 'fijo', salida: 18, haceH: 24 * 10,
    descripcion: 'Libro de Química General de Petrucci, 10ª edición. Vendido.', situacion: 'vendido', comprador: 'alejandra' });

  // Favoritos
  const insFav = db.prepare('INSERT INTO favoritos (usuario_id, producto_id, creado_en) VALUES (?,?,?)');
  [['alejandra', 'casio'], ['alejandra', 'ti84'], ['pablo', 'arduino'], ['lucia', 'silber'], ['marta', 'raspi']]
    .forEach(([k, pk]) => insFav.run(u[k], p[pk], ahora - 2 * H));

  // Valoraciones
  const insVal = db.prepare('INSERT INTO valoraciones (autor_id, valorado_id, producto_id, estrellas, comentario, creado_en) VALUES (?,?,?,?,?,?)');
  insVal.run(u.pablo, u.alejandra, p.fx82, 5, 'Muy puntual y la calculadora estaba perfecta.', ahora - 2 * D);
  insVal.run(u.alejandra, u.lucia, p.quimica, 5, 'Todo genial, el libro como nuevo.', ahora - 8 * D);
  insVal.run(u.lucia, u.alejandra, p.quimica, 4, 'Muy amable, quedamos en la cafetería.', ahora - 8 * D);

  // Conversaciones de ejemplo
  const insConv = db.prepare('INSERT INTO conversaciones (producto_id, comprador_id, vendedor_id, creado_en) VALUES (?,?,?,?)');
  const insMsg = db.prepare('INSERT INTO mensajes (conversacion_id, emisor_id, texto, leido, creado_en) VALUES (?,?,?,?,?)');
  const c1 = insConv.run(p.casio, u.pablo, u.lucia, ahora - 3 * H).lastInsertRowid;
  insMsg.run(c1, u.pablo, 'Hola, ¿sigue disponible?', 1, ahora - 3 * H);
  insMsg.run(c1, u.lucia, '¡Sí! Puedo dártela mañana en la biblioteca.', 1, ahora - 170 * MIN);
  insMsg.run(c1, u.pablo, 'Perfecto, ¿a las 12?', 0, ahora - 160 * MIN);
  const c2 = insConv.run(p.bata, u.alejandra, u.marta, ahora - 5 * H).lastInsertRowid;
  insMsg.run(c2, u.alejandra, 'Hola Marta, ¿la bata tiene alguna mancha?', 1, ahora - 5 * H);
  insMsg.run(c2, u.marta, 'Ninguna, está como nueva. La usé un cuatrimestre.', 0, ahora - 4 * H);
  const c3 = insConv.run(p.fisica, u.javier, u.alejandra, ahora - 1 * H).lastInsertRowid;
  insMsg.run(c3, u.javier, '¿Los apuntes de Física II incluyen los problemas del tema 4?', 0, ahora - 55 * MIN);
  const c4 = insConv.run(p.fx82, u.pablo, u.alejandra, ahora - 3 * D).lastInsertRowid;
  insMsg.run(c4, u.pablo, '¡He ganado la subasta! ¿Cuándo te viene bien?', 1, ahora - 3 * D);
  insMsg.run(c4, u.alejandra, 'Mañana a primera hora en la entrada, ¿te va bien?', 1, ahora - 3 * D + 30 * MIN);

  // Denuncias pendientes (las del wireframe del panel de administración)
  const insDen = db.prepare('INSERT INTO denuncias (producto_id, denunciante_id, motivo, creado_en) VALUES (?,?,?,?)');
  insDen.run(p.iphone, u.marta, 'Posible estafa: precio irreal y pide pago por adelantado', ahora - 20 * H);
  insDen.run(p.apuntesCopiados, u.lucia, 'Contenido inapropiado: exámenes copiados del campus virtual', ahora - 30 * H);
  insDen.run(p.bici, u.pablo, 'No es material académico', ahora - 32 * H);

  // Avisos
  const insAviso = db.prepare('INSERT INTO avisos (usuario_id, texto, enlace, leido, creado_en) VALUES (?,?,?,?,?)');
  insAviso.run(u.alejandra, 'Han superado tu puja en «Cálculo I - Larson (10ª edición)»: ahora va por 25,00 €', '/producto.html?id=' + p.larson, 0, ahora - 40 * MIN);
  insAviso.run(u.alejandra, 'Pablo Ruiz te ha valorado con 5 ★ por «Calculadora Casio fx-82SP X»', '/perfil.html', 1, ahora - 2 * D);
  insAviso.run(u.lucia, 'Nueva puja de 18,00 € en tu anuncio «Calculadora Casio fx-991SP X»', '/producto.html?id=' + p.casio, 0, ahora - 1 * MIN);

  return { usuarios: Object.keys(u).length, productos: Object.keys(p).length };
}

function sembrarSiVacia() {
  const n = db.prepare('SELECT COUNT(*) AS n FROM usuarios').get().n;
  if (n === 0) {
    const r = db.transaction(sembrar)();
    console.log(`[seed] Base de datos vacía: cargados ${r.usuarios} usuarios y ${r.productos} productos de demostración`);
  }
}

function resetear() {
  const tablas = ['avisos', 'valoraciones', 'mensajes', 'conversaciones', 'denuncias', 'favoritos', 'pujas', 'imagenes', 'productos', 'categorias', 'contactos', 'usuarios'];
  db.transaction(() => {
    tablas.forEach((t) => db.prepare(`DELETE FROM ${t}`).run());
    db.prepare('DELETE FROM sqlite_sequence').run();
    // Las sesiones guardadas apuntan a ids de usuario que se van a reutilizar: se cierran todas
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sesiones'").get()) db.prepare('DELETE FROM sesiones').run();
    sembrar();
  })();
}

module.exports = { sembrarSiVacia, resetear };

// Ejecución directa: node db/seed.js [--reset]
if (require.main === module) {
  if (process.argv.includes('--reset')) {
    resetear();
    console.log('[seed] Base de datos reiniciada con los datos de demostración');
  } else {
    sembrarSiVacia();
  }
  db.close();
}
