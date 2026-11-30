// Mi perfil (pestañas sin recargar) y perfil público de un vendedor (?id=)
'use strict';

(async () => {
  const yo = await PC.listo;
  const cont = document.getElementById('perfil');
  const idPublico = Number(PC.param('id'));

  const chipSituacion = (p) => {
    if (p.situacion === 'vendido') return '<span class="chip vendido">Vendido</span>';
    if (p.situacion === 'finalizado' || (p.tipo === 'subasta' && p.termina_en <= Date.now())) return '<span class="chip vendido">Terminado</span>';
    return p.tipo === 'subasta'
      ? `<span class="chip fijo">Activo</span> <span class="peque texto-suave">termina en <span class="cuenta-atras" data-termina="${p.termina_en}"></span></span>`
      : '<span class="chip fijo">Activo</span>';
  };
  const valoracionTexto = (v) => (v.total ? `${PC.estrellas(v.media)} ${String(v.media).replace('.', ',')} (${v.total} ${v.total === 1 ? 'valoración' : 'valoraciones'})` : '<span class="texto-suave">sin valoraciones</span>');
  const listaValoraciones = (vals) => (vals.length ? vals.map((v) => `
    <div class="valoracion">${PC.estrellas(v.estrellas)} <strong>${PC.esc(v.autor)}</strong> <span class="texto-suave peque">· ${PC.fecha(v.creado_en)}${v.titulo ? ' · ' + PC.esc(v.titulo) : ''}</span>
    ${v.comentario ? `<p style="margin:.3rem 0 0">${PC.esc(v.comentario)}</p>` : ''}</div>`).join('') : '<p class="vacio">Todavía no hay valoraciones.</p>');

  // ================= Perfil público =================
  if (idPublico && (!yo || yo.id !== idPublico)) {
    try {
      const u = await PC.api('/api/usuarios/' + idPublico);
      document.title = `${u.nombre} · PujaCampus`;
      cont.innerHTML = `
        <section class="caja cabecera-perfil">
          <span class="avatar grande" aria-hidden="true">${PC.esc(PC.iniciales(u.nombre))}</span>
          <div class="datos"><h1>${PC.esc(u.nombre)}</h1><div>${PC.esc(u.grado || '')} · ${valoracionTexto(u.valoracion)}</div>
          <div class="texto-suave peque">Miembro desde ${PC.mesAnio(u.creado_en)}</div></div>
        </section>
        <section class="seccion"><h2>Anuncios activos (${u.anuncios.length})</h2>
          <div class="rejilla">${u.anuncios.length ? u.anuncios.map(PC.tarjeta).join('') : '<p class="vacio">No tiene anuncios activos.</p>'}</div></section>
        <section><h2>Valoraciones</h2><div class="caja">${listaValoraciones(u.valoraciones)}</div></section>`;
      PC.tickCuentasAtras();
      PC.escucharTarjetas();
    } catch (err) { cont.innerHTML = `<p class="alerta error">${PC.esc(err.message)}</p>`; }
    return;
  }
  if (!yo) return PC.irALogin();

  // ================= Mi perfil =================
  let datos;
  async function cargar() {
    datos = await PC.api('/api/yo/perfil');
  }
  try { await cargar(); } catch (err) { cont.innerHTML = `<p class="alerta error">${PC.esc(err.message)}</p>`; return; }

  const PESTANAS = [
    ['anuncios', 'Mis anuncios'], ['pujas', 'Mis pujas'], ['compras', 'Compras'],
    ['favoritos', 'Favoritos'], ['valoraciones', 'Valoraciones'], ['avisos', 'Avisos'],
  ];
  const noLeidos = () => datos.avisos.filter((a) => !a.leido).length;

  function pintarCabecera() {
    const u = datos.usuario;
    cont.innerHTML = `
      <section class="caja cabecera-perfil">
        <span class="avatar grande" aria-hidden="true">${PC.esc(PC.iniciales(u.nombre))}</span>
        <div class="datos">
          <h1>${PC.esc(u.nombre)}</h1>
          <div>${PC.esc(u.grado || '')} · ${valoracionTexto(u.valoracion)}</div>
          <div class="texto-suave peque">${PC.esc(u.email)} · Miembro desde ${PC.mesAnio(u.creado_en)}${u.rol === 'admin' ? ' · <strong>Administrador</strong>' : ''}</div>
        </div>
        <div class="fila">
          <button class="boton borde" id="editar-perfil">Editar perfil</button>
          <button class="boton borde" id="cambiar-password">Cambiar contraseña</button>
          <a class="boton primario" href="/publicar.html">+ Publicar</a>
        </div>
      </section>
      <div class="pestanas" role="tablist" aria-label="Secciones del perfil">
        ${PESTANAS.map(([id, txt]) => `<button role="tab" id="tab-${id}" aria-controls="panel-perfil" aria-selected="false" data-tab="${id}">${txt}${id === 'avisos' ? ` <span class="contador" data-n="${noLeidos()}">${noLeidos() || ''}</span>` : ''}</button>`).join('')}
      </div>
      <div id="panel-perfil" role="tabpanel" tabindex="0"></div>`;
    document.getElementById('editar-perfil').addEventListener('click', abrirEditar);
    document.getElementById('cambiar-password').addEventListener('click', () => { fPassword.reset(); dlgPassword.showModal(); });
    cont.querySelector('.pestanas').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (b) mostrar(b.dataset.tab);
    });
    // Navegación con flechas entre pestañas (accesibilidad)
    cont.querySelector('.pestanas').addEventListener('keydown', (e) => {
      if (!['ArrowRight', 'ArrowLeft'].includes(e.key)) return;
      const tabs = [...cont.querySelectorAll('[role="tab"]')];
      const i = tabs.indexOf(document.activeElement);
      const sig = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      sig.focus(); mostrar(sig.dataset.tab);
    });
  }

  function tablaAnuncios() {
    if (!datos.anuncios.length) return '<div class="vacio"><span class="icono" aria-hidden="true">📦</span>Aún no has publicado nada. <a href="/publicar.html">Publica tu primer producto</a>.</div>';
    return `<div class="tabla-scroll"><table class="tabla">
      <thead><tr><th scope="col">Producto</th><th scope="col">Tipo</th><th scope="col">Precio / puja actual</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead>
      <tbody>${datos.anuncios.map((p) => {
        const editable = p.situacion === 'activo' && p.num_pujas === 0;
        return `<tr>
        <td><a href="/producto.html?id=${p.id}">${PC.esc(p.titulo)}</a></td>
        <td>${p.tipo === 'subasta' ? 'Subasta' : 'Precio fijo'}</td>
        <td>${PC.euros(p.precio_actual)}${p.tipo === 'subasta' ? ` <span class="texto-suave peque">(${p.num_pujas} ${p.num_pujas === 1 ? 'puja' : 'pujas'})</span>` : ''}</td>
        <td>${chipSituacion(p)}${p.situacion === 'vendido' && p.comprador_id && !p.ya_valorado ? ` · <a href="#" data-valorar="${p.id}" data-titulo="${PC.esc(p.titulo)}" data-rol="comprador">Valorar comprador</a>` : ''}</td>
        <td><div class="acciones">
          <a class="boton borde pequeno" href="/producto.html?id=${p.id}">Ver</a>
          ${editable ? `<a class="boton borde pequeno" href="/publicar.html?editar=${p.id}">Editar</a>` : ''}
          ${p.situacion === 'activo' || p.situacion === 'finalizado' ? `<button class="boton peligro pequeno" data-eliminar="${p.id}">Eliminar</button>` : ''}
        </div></td></tr>`;
      }).join('')}</tbody></table></div>`;
  }

  function tablaPujas() {
    if (!datos.pujas.length) return '<div class="vacio"><span class="icono" aria-hidden="true">🔨</span>No has pujado todavía. <a href="/catalogo.html?tipo=subasta&orden=terminan">Ver subastas en directo</a>.</div>';
    return `<div class="tabla-scroll"><table class="tabla">
      <thead><tr><th scope="col">Producto</th><th scope="col">Mi puja máxima</th><th scope="col">Puja actual</th><th scope="col">Situación</th></tr></thead>
      <tbody>${datos.pujas.map((p) => {
        const terminada = p.situacion !== 'activo' || p.termina_en <= Date.now();
        let estado;
        if (terminada) estado = p.voy_ganando ? '<span class="chip fijo">🏆 Ganada</span>' : '<span class="chip vendido">Perdida</span>';
        else estado = p.voy_ganando ? '<span class="chip fijo">Vas ganando</span>' : '<span class="chip peligro">Superada</span>';
        return `<tr><td><a href="/producto.html?id=${p.id}">${PC.esc(p.titulo)}</a></td><td>${PC.euros(p.mi_puja)}</td><td>${PC.euros(p.precio_actual)}</td>
          <td>${estado} ${!terminada ? `<span class="peque texto-suave">· termina en <span class="cuenta-atras" data-termina="${p.termina_en}"></span></span>` : ''}</td></tr>`;
      }).join('')}</tbody></table></div>`;
  }

  function tablaCompras() {
    if (!datos.compras.length) return '<div class="vacio"><span class="icono" aria-hidden="true">🛍️</span>Aquí aparecerán los productos que compres o las subastas que ganes.</div>';
    return `<div class="tabla-scroll"><table class="tabla">
      <thead><tr><th scope="col">Producto</th><th scope="col">Vendedor</th><th scope="col">Precio final</th><th scope="col">Acciones</th></tr></thead>
      <tbody>${datos.compras.map((p) => `<tr><td><a href="/producto.html?id=${p.id}">${PC.esc(p.titulo)}</a></td>
        <td><a href="/perfil.html?id=${p.vendedor.id}">${PC.esc(p.vendedor.nombre)}</a></td><td>${PC.euros(p.precio_actual)}</td>
        <td>${p.ya_valorado ? '<span class="texto-suave peque">Ya valorado ✔</span>' : `<button class="boton borde pequeno" data-valorar="${p.id}" data-titulo="${PC.esc(p.titulo)}" data-rol="vendedor">Valorar vendedor</button>`}</td></tr>`).join('')}</tbody></table></div>`;
  }

  function listaAvisos() {
    if (!datos.avisos.length) return '<div class="vacio"><span class="icono" aria-hidden="true">🔔</span>No tienes avisos. Te avisaremos si alguien supera tu puja.</div>';
    return `${noLeidos() ? '<div class="fila" style="justify-content:flex-end;margin-bottom:.8rem"><button class="boton borde pequeno" id="marcar-leidos">Marcar todos como leídos</button></div>' : ''}
      <ul class="lista-avisos">${datos.avisos.map((a) => `<li class="${a.leido ? '' : 'no-leido'}"><span>${PC.esc(a.texto)} <span class="texto-suave peque">· ${PC.hace(a.creado_en)}</span></span>
        ${a.enlace ? `<a class="boton borde pequeno" href="${PC.esc(a.enlace)}">Ver</a>` : ''}</li>`).join('')}</ul>`;
  }

  function mostrar(tab) {
    if (!PESTANAS.some(([id]) => id === tab)) tab = 'anuncios';
    cont.querySelectorAll('[role="tab"]').forEach((b) => {
      const sel = b.dataset.tab === tab;
      b.setAttribute('aria-selected', String(sel));
      b.tabIndex = sel ? 0 : -1;
    });
    const panel = document.getElementById('panel-perfil');
    panel.setAttribute('aria-labelledby', 'tab-' + tab);
    panel.innerHTML = {
      anuncios: tablaAnuncios,
      pujas: tablaPujas,
      compras: tablaCompras,
      favoritos: () => (datos.favoritos.length ? `<div class="rejilla">${datos.favoritos.map(PC.tarjeta).join('')}</div>` : '<div class="vacio"><span class="icono" aria-hidden="true">♡</span>No tienes favoritos. Pulsa «Favorito» en cualquier anuncio para guardarlo aquí.</div>'),
      valoraciones: () => `<div class="caja">${listaValoraciones(datos.valoraciones)}</div>`,
      avisos: listaAvisos,
    }[tab]();
    history.replaceState(null, '', '#' + tab);
    PC.tickCuentasAtras();
  }

  // Acciones dentro del panel (delegación de eventos)
  cont.addEventListener('click', async (e) => {
    const eliminar = e.target.closest('[data-eliminar]');
    if (eliminar) {
      if (!confirm('¿Eliminar este anuncio? No se puede deshacer.')) return;
      try {
        await PC.api('/api/productos/' + eliminar.dataset.eliminar, { metodo: 'DELETE' });
        datos.anuncios = datos.anuncios.filter((p) => String(p.id) !== eliminar.dataset.eliminar);
        mostrar('anuncios'); PC.toast('Anuncio eliminado');
      } catch (err) { PC.error(err); }
      return;
    }
    const valorar = e.target.closest('[data-valorar]');
    if (valorar) { e.preventDefault(); abrirValorar(valorar.dataset.valorar, valorar.dataset.titulo, valorar.dataset.rol); return; }
    if (e.target.id === 'marcar-leidos') {
      try {
        await PC.api('/api/yo/avisos', { metodo: 'PATCH' });
        datos.avisos.forEach((a) => { a.leido = 1; });
        PC.contador('avisos', 0);
        pintarCabecera(); mostrar('avisos');
      } catch (err) { PC.error(err); }
    }
  });

  // ---------- Editar perfil ----------
  const dlgPerfil = document.getElementById('dialogo-perfil');
  const fPerfil = document.getElementById('form-perfil');
  // ---------- Cambiar contraseña ----------
  const dlgPassword = document.getElementById('dialogo-password');
  const fPassword = document.getElementById('form-password');
  dlgPassword.querySelector('[data-cerrar]').addEventListener('click', () => dlgPassword.close());
  fPassword.addEventListener('submit', async (e) => {
    e.preventDefault();
    const reglas = {
      actual: (v) => (v ? '' : 'Introduce tu contraseña actual'),
      nueva: (v) => (!PC.validar.password(v) ? 'Mínimo 8 caracteres, con letras y números' : v === fPassword.actual.value ? 'Debe ser distinta de la actual' : ''),
      nueva2: (v) => (v === fPassword.nueva.value ? '' : 'Las contraseñas no coinciden'),
    };
    let primero = null;
    for (const [campo, regla] of Object.entries(reglas)) {
      const m = regla(fPassword[campo].value);
      PC.marcarCampo(fPassword[campo], m);
      if (m && !primero) primero = fPassword[campo];
    }
    if (primero) return primero.focus();
    const boton = fPassword.querySelector('[type="submit"]');
    boton.disabled = true;
    try {
      await PC.api('/api/auth/password', { metodo: 'PUT', datos: { actual: fPassword.actual.value, nueva: fPassword.nueva.value, nueva2: fPassword.nueva2.value } });
      dlgPassword.close();
      PC.toast('Contraseña cambiada. Se ha cerrado la sesión en tus otros dispositivos.', { tipo: 'exito' });
    } catch (err) {
      if (err.status === 422) PC.erroresServidor(fPassword, err); else PC.error(err);
    } finally { boton.disabled = false; }
  });

  function abrirEditar() {
    fPerfil.nombre.value = datos.usuario.nombre;
    fPerfil.grado.value = datos.usuario.grado;
    dlgPerfil.showModal();
  }
  dlgPerfil.querySelector('[data-cerrar]').addEventListener('click', () => dlgPerfil.close());
  fPerfil.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = PC.validar.longitud(fPerfil.nombre.value, 3, 60) ? '' : 'Entre 3 y 60 caracteres';
    PC.marcarCampo(fPerfil.nombre, msg);
    if (msg) return;
    try {
      const r = await PC.api('/api/yo', { metodo: 'PATCH', datos: { nombre: fPerfil.nombre.value, grado: fPerfil.grado.value } });
      datos.usuario.nombre = r.nombre; datos.usuario.grado = r.grado;
      dlgPerfil.close();
      const tab = location.hash.slice(1);
      pintarCabecera(); mostrar(tab);
      document.querySelectorAll('[data-nombre-usuario]').forEach((el) => { el.textContent = r.nombre; });
      document.querySelectorAll('[data-iniciales]').forEach((el) => { el.textContent = PC.iniciales(r.nombre); });
      PC.toast('Perfil actualizado', { tipo: 'exito' });
    } catch (err) { PC.erroresServidor(fPerfil, err); PC.error(err); }
  });

  // ---------- Valorar ----------
  const dlgVal = document.getElementById('dialogo-valorar');
  const fVal = document.getElementById('form-valorar');
  let productoValorar = null;
  function abrirValorar(id, titulo, rol) {
    productoValorar = Number(id);
    fVal.reset();
    document.getElementById('titulo-valorar').textContent = rol === 'comprador' ? 'Valorar al comprador' : 'Valorar al vendedor';
    document.getElementById('valorar-texto').textContent = `¿Qué tal fue la compraventa de «${titulo}»?`;
    dlgVal.showModal();
  }
  dlgVal.querySelector('[data-cerrar]').addEventListener('click', () => dlgVal.close());
  fVal.addEventListener('submit', async (e) => {
    e.preventDefault();
    const estrellas = Number((fVal.querySelector('input[name="estrellas"]:checked') || {}).value);
    if (!estrellas) { PC.marcarCampo(fVal.querySelector('input[name="estrellas"]'), 'Elige de 1 a 5 estrellas'); return; }
    try {
      await PC.api('/api/valoraciones', { metodo: 'POST', datos: { productoId: productoValorar, estrellas, comentario: fVal.comentario.value } });
      dlgVal.close();
      PC.toast('¡Gracias por tu valoración!', { tipo: 'exito' });
      await cargar(); const tab = location.hash.slice(1); pintarCabecera(); mostrar(tab);
    } catch (err) { dlgVal.close(); PC.error(err); }
  });

  // Avisos nuevos en tiempo real: se añaden a la pestaña
  if (PC.socket) {
    PC.socket.on('aviso:nuevo', (a) => {
      datos.avisos.unshift({ ...a, leido: 0 });
      const tab = location.hash.slice(1);
      const c = cont.querySelector('[data-tab="avisos"] .contador');
      if (c) { c.dataset.n = noLeidos(); c.textContent = noLeidos(); }
      if (tab === 'avisos') mostrar('avisos');
    });
  }

  pintarCabecera();
  mostrar(location.hash.slice(1));
  window.addEventListener('hashchange', () => mostrar(location.hash.slice(1)));
})();
