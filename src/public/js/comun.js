/* =========================================================================
   PujaCampus · JS común a todas las páginas (JS propio, sin librerías)
   - PC.api(): fetch con gestión de errores HTTP
   - Sesión y menú según el rol (invitado / usuario / admin)
   - Conexión Socket.IO global, avisos en tiempo real y contadores
   - Utilidades: formato de euros, fechas, cuentas atrás, toasts, tarjetas
   ========================================================================= */
'use strict';

const PC = (window.PC = window.PC || {});

/* ---------- Petición a la API ---------- */
class ApiError extends Error {
  constructor(status, mensaje, detalles) { super(mensaje); this.status = status; this.detalles = detalles || {}; }
}
PC.ApiError = ApiError;

PC.api = async function api(url, { metodo = 'GET', datos, formData } = {}) {
  const opciones = { method: metodo, headers: { Accept: 'application/json' }, credentials: 'same-origin' };
  if (formData) opciones.body = formData;
  else if (datos !== undefined) { opciones.headers['Content-Type'] = 'application/json'; opciones.body = JSON.stringify(datos); }
  let res;
  try {
    res = await fetch(url, opciones);
  } catch {
    throw new ApiError(0, 'No hay conexión con el servidor. Comprueba tu conexión e inténtalo de nuevo.');
  }
  if (res.status === 204) return null;
  let cuerpo = null;
  try { cuerpo = await res.json(); } catch { /* respuesta sin JSON */ }
  if (!res.ok) {
    throw new ApiError(res.status, (cuerpo && cuerpo.error) || `Error ${res.status}`, cuerpo && cuerpo.detalles);
  }
  return cuerpo;
};

/* ---------- Utilidades de formato ---------- */
PC.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
PC.euros = (n) => Number(n).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
PC.fecha = (ms) => new Date(ms).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
PC.fechaHora = (ms) => new Date(ms).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
PC.hora = (ms) => new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
PC.mesAnio = (ms) => new Date(ms).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
PC.iniciales = (nombre) => String(nombre || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('');
PC.ESTADOS = { nuevo: 'Nuevo', 'como-nuevo': 'Como nuevo', 'buen-estado': 'Buen estado', usado: 'Usado' };
PC.param = (nombre) => new URLSearchParams(location.search).get(nombre);

PC.hace = function hace(ms) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 45) return 'ahora mismo';
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ayer' : `hace ${d} días`;
};

// Texto de cuenta atrás: "02:14:05", "1 día 3 h" o "Terminada"
PC.restante = function restante(terminaEn) {
  const s = Math.floor((terminaEn - Date.now()) / 1000);
  if (s <= 0) return 'Terminada';
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const seg = s % 60;
  if (d >= 1) return `${d} ${d === 1 ? 'día' : 'días'} ${h} h`;
  return [h, m, seg].map((n) => String(n).padStart(2, '0')).join(':');
};

// Actualiza cada segundo todos los elementos con data-termina
function tickCuentasAtras() {
  document.querySelectorAll('[data-termina]').forEach((el) => {
    const t = Number(el.dataset.termina);
    el.textContent = PC.restante(t);
    el.classList.toggle('urgente', t - Date.now() < 3600 * 1000);
  });
}
setInterval(tickCuentasAtras, 1000);
PC.tickCuentasAtras = tickCuentasAtras;

/* ---------- Toasts (notificaciones en pantalla) ---------- */
PC.toast = function toast(mensaje, { tipo = 'info', enlace, duracion = 5000 } = {}) {
  let cont = document.querySelector('.toasts');
  if (!cont) {
    cont = document.createElement('div');
    cont.className = 'toasts';
    cont.setAttribute('role', 'status');
    cont.setAttribute('aria-live', 'polite');
    document.body.append(cont);
  }
  const t = document.createElement('div');
  t.className = 'toast ' + tipo;
  t.innerHTML = `<div>${PC.esc(mensaje)}${enlace ? ` <a href="${PC.esc(enlace)}">Ver</a>` : ''}</div><button type="button" aria-label="Cerrar">×</button>`;
  t.querySelector('button').addEventListener('click', () => t.remove());
  cont.append(t);
  setTimeout(() => t.remove(), duracion);
};
PC.error = (err) => PC.toast(err && err.message ? err.message : 'Ha ocurrido un error', { tipo: 'error', duracion: 7000 });

/* ---------- Componentes reutilizables ---------- */
PC.tarjeta = function tarjeta(p) {
  const subasta = p.tipo === 'subasta';
  const precio = subasta
    ? `<div class="precio" data-precio>${PC.euros(p.precio_actual)} <small>${p.num_pujas ? 'puja actual' : 'precio de salida'}</small></div>
       <div class="meta">Termina en <span class="cuenta-atras" data-termina="${p.termina_en}">${PC.restante(p.termina_en)}</span></div>`
    : `<div class="precio">${PC.euros(p.precio_actual)} <small>precio fijo</small></div>
       <div class="meta">Publicado ${PC.hace(p.creado_en)}</div>`;
  return `<article class="tarjeta" data-producto="${p.id}">
    <div class="foto"><img src="${PC.esc(p.imagen)}" alt="" loading="lazy">
      <span class="chip chip-tipo ${subasta ? 'subasta' : 'fijo'}">${subasta ? 'Subasta' : 'Precio fijo'}</span></div>
    <div class="cuerpo">
      <h3><a href="/producto.html?id=${p.id}">${PC.esc(p.titulo)}</a></h3>
      ${precio}
      <div class="pie-tarjeta"><span>${PC.esc(p.categoria || '')}</span><span data-num-pujas>${subasta ? `${p.num_pujas} ${p.num_pujas === 1 ? 'puja' : 'pujas'}` : PC.esc(PC.ESTADOS[p.estado] || '')}</span></div>
    </div>
  </article>`;
};

PC.estrellas = (media) => {
  const n = Math.round(media || 0);
  return `<span class="estrellas" aria-hidden="true">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>`;
};

// Actualiza en directo las tarjetas de subastas visibles (inicio y catálogo)
PC.escucharTarjetas = function escucharTarjetas() {
  if (!PC.socket) return;
  PC.socket.on('subasta:actualizada', ({ productoId, precio, numPujas, terminaEn }) => {
    document.querySelectorAll(`.tarjeta[data-producto="${productoId}"]`).forEach((t) => {
      const ca = t.querySelector('[data-termina]');
      if (ca && terminaEn) ca.dataset.termina = terminaEn; // la subasta se ha prorrogado
      const el = t.querySelector('[data-precio]');
      if (el) el.innerHTML = `${PC.euros(precio)} <small>${numPujas ? 'puja actual' : 'precio de salida'}</small>`;
      const np = t.querySelector('[data-num-pujas]');
      if (np) np.textContent = `${numPujas} ${numPujas === 1 ? 'puja' : 'pujas'}`;
      t.classList.remove('actualizada'); void t.offsetWidth; t.classList.add('actualizada');
    });
  });
  PC.socket.on('subasta:finalizada', ({ productoId }) => {
    document.querySelectorAll(`.tarjeta[data-producto="${productoId}"] [data-termina]`).forEach((el) => {
      el.removeAttribute('data-termina'); el.textContent = 'Terminada';
    });
  });
};

/* ---------- Validación en cliente (mismas reglas que el servidor) ---------- */
PC.validar = {
  emailUni: (v) => /^[^\s@]+@(usp\.ceu\.es|ceu\.es)$/i.test(v.trim()),
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()),
  password: (v) => v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v),
  longitud: (v, min, max) => v.trim().length >= min && v.trim().length <= max,
};

// Muestra/limpia el error de un campo (busca el contenedor .campo y su .msg-error)
PC.marcarCampo = function marcarCampo(input, mensaje) {
  const campo = input.closest('.campo') || input.closest('fieldset');
  if (!campo) return;
  let msg = campo.querySelector('.msg-error');
  if (!msg) { msg = document.createElement('div'); msg.className = 'msg-error'; campo.append(msg); }
  if (!msg.id) msg.id = (input.id || input.name) + '-error';
  msg.textContent = mensaje || '';
  campo.classList.toggle('error', !!mensaje);
  campo.classList.toggle('ok', !mensaje && input.value !== '');
  input.setAttribute('aria-invalid', mensaje ? 'true' : 'false');
  input.setAttribute('aria-describedby', msg.id);
};

// Pinta los errores por campo que devuelve el servidor (422)
PC.erroresServidor = function erroresServidor(form, err) {
  const det = (err && err.detalles) || {};
  let primero = null;
  Object.entries(det).forEach(([nombre, mensaje]) => {
    const input = form.elements[nombre];
    if (input && input.nodeType === 1 && typeof mensaje === 'string') { PC.marcarCampo(input, mensaje); primero = primero || input; }
  });
  if (primero) primero.focus();
};

/* ---------- Sesión, menú y tiempo real ---------- */
PC.usuario = null;

function pintarCabecera(u) {
  document.body.dataset.rol = u ? (u.rol === 'admin' ? 'admin' : 'usuario') : 'invitado';
  if (!u) return;
  document.querySelectorAll('[data-nombre-usuario]').forEach((el) => { el.textContent = u.nombre; });
  document.querySelectorAll('[data-email-usuario]').forEach((el) => { el.textContent = u.email; });
  document.querySelectorAll('[data-iniciales]').forEach((el) => { el.textContent = PC.iniciales(u.nombre); });
  PC.contador('mensajes', u.mensajesSinLeer);
  PC.contador('avisos', u.avisosSinLeer);
}

PC.contador = function contador(tipo, n) {
  document.querySelectorAll(`[data-contador="${tipo}"]`).forEach((el) => { el.dataset.n = n; el.textContent = n > 0 ? n : ''; });
  if (tipo === 'avisos') document.querySelectorAll('.avatar-boton .punto').forEach((p) => { p.hidden = !(n > 0); });
};
PC.sumarContador = (tipo) => {
  const el = document.querySelector(`[data-contador="${tipo}"]`);
  PC.contador(tipo, (Number(el && el.dataset.n) || 0) + 1);
};

function conectarSocket() {
  if (typeof io !== 'function') return; // la librería cliente no se ha cargado
  PC.socket = io({ withCredentials: true });
  PC.socket.on('connect_error', () => { /* reintenta solo; no molestamos al usuario */ });
  PC.socket.on('aviso:nuevo', (a) => {
    PC.sumarContador('avisos');
    PC.toast(a.texto, { enlace: a.enlace });
  });
  PC.socket.on('chat:notificacion', (m) => {
    if (document.body.dataset.pagina === 'mensajes') return; // la propia página lo gestiona
    PC.sumarContador('mensajes');
    PC.toast(`Mensaje de ${m.emisor}: ${m.texto.slice(0, 60)}`, { enlace: '/mensajes.html?c=' + m.conversacionId });
  });
  PC.socket.on('sesion:bloqueada', () => {
    PC.toast('Tu cuenta ha sido bloqueada por la administración', { tipo: 'error' });
    setTimeout(() => { location.href = '/'; }, 2500);
  });
}

function prepararMenu() {
  const boton = document.querySelector('.boton-menu');
  const menu = document.getElementById('menu-principal');
  if (boton && menu) {
    boton.addEventListener('click', () => {
      const abierto = menu.classList.toggle('abierto');
      boton.setAttribute('aria-expanded', String(abierto));
    });
  }
  const av = document.querySelector('.avatar-boton');
  const desp = document.getElementById('menu-usuario');
  if (av && desp) {
    av.addEventListener('click', (e) => {
      e.stopPropagation();
      const abierto = desp.classList.toggle('abierto');
      av.setAttribute('aria-expanded', String(abierto));
    });
    document.addEventListener('click', (e) => { if (!desp.contains(e.target)) { desp.classList.remove('abierto'); av.setAttribute('aria-expanded', 'false'); } });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') desp.classList.remove('abierto'); });
  }
  // Marca la página actual en el menú
  const actual = location.pathname === '/' ? '/index.html' : location.pathname;
  document.querySelectorAll('.menu a.enlace-menu').forEach((a) => {
    if (new URL(a.href).pathname === actual && !a.hash) a.setAttribute('aria-current', 'page');
  });
  // Buscador de la cabecera
  const busc = document.querySelector('.buscador');
  if (busc) {
    const q = PC.param('q');
    if (q && busc.q) busc.q.value = q;
  }
  // Cerrar sesión
  document.querySelectorAll('[data-accion="logout"]').forEach((b) => b.addEventListener('click', async () => {
    try { await PC.api('/api/auth/logout', { metodo: 'POST' }); location.href = '/'; } catch (err) { PC.error(err); }
  }));
  // Enlaces que requieren sesión: si es invitado, a login con vuelta a la página actual
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-requiere-sesion]');
    if (a && !PC.usuario) {
      e.preventDefault();
      PC.irALogin(a.getAttribute('href'));
    }
  });
}

PC.irALogin = (volverA) => {
  location.href = '/login.html?next=' + encodeURIComponent(volverA || location.pathname + location.search);
};

// Promesa que resuelve con el usuario (o null) cuando la sesión está cargada
PC.listo = (async () => {
  await new Promise((r) => (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', r) : r()));
  prepararMenu();
  try {
    const { usuario } = await PC.api('/api/auth/yo');
    PC.usuario = usuario;
  } catch { PC.usuario = null; }
  pintarCabecera(PC.usuario);
  conectarSocket();
  tickCuentasAtras();
  return PC.usuario;
})();
