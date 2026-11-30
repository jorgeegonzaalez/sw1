// Validación en el SERVIDOR de los datos que llegan de los formularios.
// Nunca nos fiamos de la validación del cliente: aquí se repiten todas las reglas.
const { HttpError } = require('./errores');

const DOMINIOS_UNIVERSIDAD = ['usp.ceu.es', 'ceu.es'];
const ESTADOS = ['nuevo', 'como-nuevo', 'buen-estado', 'usado'];
const TIPOS = ['subasta', 'fijo'];
const PUJA_MAXIMA = 10000;
const RE_EMAIL = /^[^\s@]+@([^\s@]+\.[^\s@]+)$/;

const texto = (v) => (typeof v === 'string' ? v.trim() : '');

// En LIKE, "%" y "_" son comodines: los escapamos para buscar el texto literal (usar con ESCAPE '\\')
const escaparLike = (s) => s.replace(/[\\%_]/g, (c) => '\\' + c);

function lanzarSiErrores(errores) {
  if (Object.keys(errores).length) {
    throw new HttpError(422, 'Revisa los datos del formulario', errores);
  }
}

function esEmailUniversitario(email) {
  const m = RE_EMAIL.exec(email);
  return !!m && DOMINIOS_UNIVERSIDAD.includes(m[1].toLowerCase());
}

function validarRegistro(body) {
  const datos = {
    nombre: texto(body.nombre),
    email: texto(body.email).toLowerCase(),
    grado: texto(body.grado),
    password: typeof body.password === 'string' ? body.password : '',
    password2: typeof body.password2 === 'string' ? body.password2 : '',
    terminos: body.terminos === true || body.terminos === 'on' || body.terminos === 'true',
  };
  const e = {};
  if (datos.nombre.length < 3 || datos.nombre.length > 60) e.nombre = 'El nombre debe tener entre 3 y 60 caracteres';
  if (!RE_EMAIL.test(datos.email)) e.email = 'Introduce un correo válido';
  else if (!esEmailUniversitario(datos.email)) e.email = 'Solo se admiten correos de la universidad (@usp.ceu.es o @ceu.es)';
  if (!datos.grado) e.grado = 'Selecciona tu grado';
  if (!passwordSegura(datos.password)) {
    e.password = 'La contraseña debe tener al menos 8 caracteres, con letras y números';
  }
  if (datos.password !== datos.password2) e.password2 = 'Las contraseñas no coinciden';
  if (!datos.terminos) e.terminos = 'Debes aceptar los términos y la política de privacidad';
  lanzarSiErrores(e);
  return datos;
}

function validarLogin(body) {
  const email = texto(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const e = {};
  if (!RE_EMAIL.test(email)) e.email = 'Introduce un correo válido';
  if (!password) e.password = 'Introduce tu contraseña';
  lanzarSiErrores(e);
  return { email, password };
}

function passwordSegura(p) {
  return p.length >= 8 && p.length <= 72 && /[A-Za-z]/.test(p) && /\d/.test(p);
}

function validarCambioPassword(body) {
  const str = (x) => (typeof x === 'string' ? x : '');
  const d = { actual: str(body.actual), nueva: str(body.nueva), nueva2: str(body.nueva2) };
  const e = {};
  if (!d.actual) e.actual = 'Introduce tu contraseña actual';
  if (!passwordSegura(d.nueva)) e.nueva = 'La contraseña debe tener al menos 8 caracteres, con letras y números';
  else if (d.nueva === d.actual) e.nueva = 'La nueva contraseña debe ser distinta de la actual';
  if (d.nueva !== d.nueva2) e.nueva2 = 'Las contraseñas no coinciden';
  lanzarSiErrores(e);
  return d;
}

// Validación del formulario de publicar / editar producto
function validarProducto(body, { categoriasValidas, edicion = false } = {}) {
  const datos = {
    titulo: texto(body.titulo),
    descripcion: texto(body.descripcion),
    categoria_id: Number(body.categoria_id),
    estado: texto(body.estado),
    tipo: texto(body.tipo),
    precio_salida: Number(String(body.precio_salida ?? '').replace(',', '.')),
    termina_en: body.termina_en ? new Date(body.termina_en).getTime() : null,
  };
  const e = {};
  if (datos.titulo.length < 5 || datos.titulo.length > 80) e.titulo = 'El título debe tener entre 5 y 80 caracteres';
  if (datos.descripcion.length < 20 || datos.descripcion.length > 1000) e.descripcion = 'La descripción debe tener entre 20 y 1000 caracteres';
  if (!categoriasValidas.includes(datos.categoria_id)) e.categoria_id = 'Selecciona una categoría válida';
  if (!ESTADOS.includes(datos.estado)) e.estado = 'Selecciona el estado del producto';
  if (!TIPOS.includes(datos.tipo)) e.tipo = 'Elige subasta o precio fijo';
  if (!Number.isFinite(datos.precio_salida) || datos.precio_salida < 1 || datos.precio_salida > 5000) {
    e.precio_salida = 'El precio debe estar entre 1 € y 5000 €';
  } else {
    datos.precio_salida = Math.round(datos.precio_salida * 100) / 100;
  }
  if (datos.tipo === 'subasta') {
    const ahora = Date.now();
    if (!datos.termina_en || Number.isNaN(datos.termina_en)) e.termina_en = 'Indica la fecha y hora de fin de la subasta';
    else if (datos.termina_en < ahora + 10 * 60 * 1000) e.termina_en = 'La subasta debe durar al menos 10 minutos';
    else if (datos.termina_en > ahora + 30 * 24 * 3600 * 1000) e.termina_en = 'La subasta no puede durar más de 30 días';
  } else {
    datos.termina_en = null;
  }
  lanzarSiErrores(e);
  return datos;
}

function validarPuja(body) {
  const cantidad = Number(String(body.cantidad ?? '').replace(',', '.'));
  if (!Number.isFinite(cantidad) || cantidad <= 0) {
    throw new HttpError(422, 'Introduce una cantidad válida', { cantidad: 'Introduce una cantidad válida' });
  }
  // Tope para evitar pujas absurdas por error de tecleo (p. ej. 15000 en vez de 15,00)
  if (cantidad > PUJA_MAXIMA) {
    throw new HttpError(422, `La puja no puede superar ${PUJA_MAXIMA} €`, { cantidad: `Máximo ${PUJA_MAXIMA} €` });
  }
  return { cantidad: Math.round(cantidad * 100) / 100, avisar: !!body.avisar };
}

function validarContacto(body) {
  const datos = { nombre: texto(body.nombre), email: texto(body.email).toLowerCase(), mensaje: texto(body.mensaje) };
  const e = {};
  if (datos.nombre.length < 2 || datos.nombre.length > 60) e.nombre = 'Escribe tu nombre (2-60 caracteres)';
  if (!RE_EMAIL.test(datos.email)) e.email = 'Introduce un correo válido';
  if (datos.mensaje.length < 10 || datos.mensaje.length > 1000) e.mensaje = 'El mensaje debe tener entre 10 y 1000 caracteres';
  lanzarSiErrores(e);
  return datos;
}

function validarMensajeChat(textoMsg) {
  const t = texto(textoMsg);
  if (!t) throw new HttpError(422, 'El mensaje está vacío');
  if (t.length > 500) throw new HttpError(422, 'El mensaje no puede superar los 500 caracteres');
  return t;
}

function validarValoracion(body) {
  const estrellas = Number(body.estrellas);
  const comentario = texto(body.comentario).slice(0, 300);
  if (!Number.isInteger(estrellas) || estrellas < 1 || estrellas > 5) {
    throw new HttpError(422, 'La valoración debe ser de 1 a 5 estrellas', { estrellas: 'Elige de 1 a 5 estrellas' });
  }
  return { estrellas, comentario };
}

function validarDenuncia(body) {
  const motivo = texto(body.motivo);
  if (motivo.length < 5 || motivo.length > 200) {
    throw new HttpError(422, 'Explica el motivo de la denuncia (5-200 caracteres)', { motivo: 'Entre 5 y 200 caracteres' });
  }
  return { motivo };
}

module.exports = {
  ESTADOS, TIPOS, esEmailUniversitario,
  PUJA_MAXIMA, escaparLike,
  validarRegistro, validarLogin, validarCambioPassword, validarProducto, validarPuja,
  validarContacto, validarMensajeChat, validarValoracion, validarDenuncia,
};
