// Panel de administración: resumen, denuncias, moderación de anuncios, usuarios, categorías y contacto
'use strict';

(async () => {
  const yo = await PC.listo;
  if (!yo || yo.rol !== 'admin') return;
  const cont = document.getElementById('contenido-admin');
  const cifras = document.getElementById('cifras');
  const menu = document.querySelector('.admin-menu');
  let seccion = location.hash.slice(1) || 'resumen';

  async function pintarCifras() {
    try {
      const r = await PC.api('/api/admin/resumen');
      cifras.innerHTML = `
        <div class="cifra"><span>Usuarios</span><strong>${r.usuarios}</strong></div>
        <div class="cifra"><span>Anuncios activos</span><strong>${r.anuncios}</strong></div>
        <div class="cifra"><span>Subastas en directo</span><strong>${r.subastas}</strong></div>
        <div class="cifra ${r.denuncias ? 'alerta-cifra' : ''}"><span>Denuncias pendientes</span><strong>${r.denuncias}</strong></div>`;
      PC.contador('denuncias', r.denuncias);
      return r;
    } catch (err) { PC.error(err); return null; }
  }

  const tabla = (cabeceras, filas, vacio) => (filas.length
    ? `<div class="tabla-scroll"><table class="tabla"><thead><tr>${cabeceras.map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${filas.join('')}</tbody></table></div>`
    : `<p class="vacio">${vacio}</p>`);

  const secciones = {
    async resumen() {
      const [r, den] = await Promise.all([PC.api('/api/admin/resumen'), PC.api('/api/admin/denuncias')]);
      return `<div class="caja">
        <h2>Resumen</h2>
        <p>Hay <strong>${r.vendidos}</strong> productos vendidos, <strong>${r.anuncios}</strong> anuncios activos y <strong>${r.contactos}</strong> mensajes de contacto.</p>
        ${den.length ? `<p class="alerta error">Tienes ${den.length} ${den.length === 1 ? 'denuncia pendiente' : 'denuncias pendientes'} de revisar. <a href="#denuncias" data-ir="denuncias">Revisar ahora</a></p>` : '<p class="alerta exito">No hay denuncias pendientes. ¡Todo en orden!</p>'}
      </div>`;
    },
    async denuncias() {
      const den = await PC.api('/api/admin/denuncias');
      return `<h2>Denuncias pendientes</h2>${tabla(['Anuncio', 'Motivo', 'Denunciado por', 'Fecha', 'Acciones'], den.map((d) => `<tr>
        <td><a href="/producto.html?id=${d.producto_id}">${PC.esc(d.titulo)}</a><br><span class="peque texto-suave">de ${PC.esc(d.vendedor)}${d.producto_situacion === 'eliminado' ? ' · <strong>eliminado</strong>' : ''}</span></td>
        <td>${PC.esc(d.motivo)}</td><td>${PC.esc(d.denunciante)}</td><td>${PC.fecha(d.creado_en)}</td>
        <td><div class="acciones">
          <a class="boton borde pequeno" href="/producto.html?id=${d.producto_id}">Ver anuncio</a>
          ${d.producto_situacion !== 'eliminado' ? `<button class="boton peligro pequeno" data-accion="eliminar-anuncio" data-producto="${d.producto_id}" data-denuncia="${d.id}">Eliminar</button>` : ''}
          <button class="boton peligro pequeno" data-accion="bloquear" data-usuario="${d.vendedor_id}" data-denuncia="${d.id}">Bloquear usuario</button>
          <button class="boton borde pequeno" data-accion="descartar" data-denuncia="${d.id}">Descartar</button>
        </div></td></tr>`), 'No hay denuncias pendientes. 🎉')}`;
    },
    async anuncios() {
      const lista = await PC.api('/api/admin/productos');
      return `<div class="fila-entre"><h2>Moderar anuncios</h2><input type="search" id="filtro-tabla" placeholder="Filtrar por título o vendedor" style="max-width:280px" aria-label="Filtrar anuncios"></div>
        ${tabla(['Anuncio', 'Vendedor', 'Tipo', 'Precio', 'Estado', 'Acciones'], lista.map((p) => `<tr data-buscar="${PC.esc((p.titulo + ' ' + p.vendedor.nombre).toLowerCase())}">
          <td><a href="/producto.html?id=${p.id}">${PC.esc(p.titulo)}</a></td><td>${PC.esc(p.vendedor.nombre)}</td>
          <td>${p.tipo === 'subasta' ? 'Subasta' : 'Precio fijo'}</td><td>${PC.euros(p.precio_actual)}</td><td>${PC.esc(p.situacion)}</td>
          <td><button class="boton peligro pequeno" data-accion="eliminar-anuncio" data-producto="${p.id}">Eliminar</button></td></tr>`), 'No hay anuncios.')}`;
    },
    async usuarios() {
      const lista = await PC.api('/api/admin/usuarios');
      return `<div class="fila-entre"><h2>Usuarios</h2><input type="search" id="filtro-tabla" placeholder="Filtrar por nombre o correo" style="max-width:280px" aria-label="Filtrar usuarios"></div>
        ${tabla(['Nombre', 'Correo', 'Grado', 'Anuncios', 'Estado', 'Acciones'], lista.map((u) => `<tr data-buscar="${PC.esc((u.nombre + ' ' + u.email).toLowerCase())}">
          <td><a href="/perfil.html?id=${u.id}">${PC.esc(u.nombre)}</a>${u.rol === 'admin' ? ' <span class="chip">admin</span>' : ''}</td><td>${PC.esc(u.email)}</td>
          <td>${PC.esc(u.grado || '')}</td><td>${u.anuncios}</td><td>${u.bloqueado ? '<span class="chip peligro">Bloqueado</span>' : '<span class="chip fijo">Activo</span>'}</td>
          <td>${u.rol === 'admin' ? '' : u.bloqueado
            ? `<button class="boton borde pequeno" data-accion="desbloquear" data-usuario="${u.id}">Desbloquear</button>`
            : `<button class="boton peligro pequeno" data-accion="bloquear" data-usuario="${u.id}">Bloquear</button>`}</td></tr>`), 'No hay usuarios.')}`;
    },
    async categorias() {
      const lista = await PC.api('/api/admin/categorias');
      return `<h2>Categorías</h2>
        <form id="form-categoria" class="caja fila" novalidate style="margin-bottom:1rem;align-items:flex-start">
          <div class="campo" style="flex:1;margin:0"><label class="sr-only" for="nueva-cat">Nueva categoría</label><input id="nueva-cat" name="nombre" type="text" maxlength="30" placeholder="Nombre de la nueva categoría"></div>
          <button class="boton oscuro" type="submit">Añadir categoría</button>
        </form>
        ${tabla(['Nombre', 'Productos', 'Acciones'], lista.map((c) => `<tr><td>${PC.esc(c.nombre)}</td><td>${c.productos}</td>
          <td><div class="acciones"><button class="boton borde pequeno" data-accion="renombrar" data-cat="${c.id}" data-nombre="${PC.esc(c.nombre)}">Renombrar</button>
          <button class="boton peligro pequeno" data-accion="borrar-cat" data-cat="${c.id}">Borrar</button></div></td></tr>`), 'No hay categorías.')}`;
    },
    async contactos() {
      const lista = await PC.api('/api/admin/contactos');
      return `<h2>Mensajes de contacto</h2>${tabla(['Fecha', 'Nombre', 'Correo', 'Mensaje'], lista.map((c) => `<tr><td>${PC.fechaHora(c.creado_en)}</td>
        <td>${PC.esc(c.nombre)}</td><td><a href="mailto:${PC.esc(c.email)}">${PC.esc(c.email)}</a></td><td>${PC.esc(c.mensaje)}</td></tr>`), 'No hay mensajes.')}`;
    },
  };

  async function ir(nombre) {
    if (!secciones[nombre]) nombre = 'resumen';
    seccion = nombre;
    history.replaceState(null, '', '#' + nombre);
    menu.querySelectorAll('button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.seccion === nombre)));
    cont.innerHTML = '<p class="cargando">Cargando…</p>';
    try {
      cont.innerHTML = await secciones[nombre]();
    } catch (err) { cont.innerHTML = `<p class="alerta error">${PC.esc(err.message)}</p>`; }
    const filtro = document.getElementById('filtro-tabla');
    if (filtro) filtro.addEventListener('input', () => {
      const t = filtro.value.trim().toLowerCase();
      cont.querySelectorAll('tr[data-buscar]').forEach((tr) => { tr.hidden = t && !tr.dataset.buscar.includes(t); });
    });
    const fCat = document.getElementById('form-categoria');
    if (fCat) fCat.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nombreCat = fCat.nombre.value.trim();
      if (nombreCat.length < 3) return PC.marcarCampo(fCat.nombre, 'Mínimo 3 caracteres');
      try { await PC.api('/api/admin/categorias', { metodo: 'POST', datos: { nombre: nombreCat } }); PC.toast('Categoría creada', { tipo: 'exito' }); ir('categorias'); } catch (err) { PC.marcarCampo(fCat.nombre, err.message); }
    });
  }

  menu.addEventListener('click', (e) => { const b = e.target.closest('[data-seccion]'); if (b) ir(b.dataset.seccion); });

  cont.addEventListener('click', async (e) => {
    const irA = e.target.closest('[data-ir]');
    if (irA) { e.preventDefault(); ir(irA.dataset.ir); return; }
    const b = e.target.closest('[data-accion]');
    if (!b) return;
    const { accion } = b.dataset;
    try {
      if (accion === 'eliminar-anuncio') {
        if (!confirm('¿Eliminar este anuncio? Se avisará al vendedor.')) return;
        await PC.api('/api/productos/' + b.dataset.producto, { metodo: 'DELETE' });
        if (b.dataset.denuncia) await PC.api('/api/admin/denuncias/' + b.dataset.denuncia, { metodo: 'PATCH', datos: { situacion: 'resuelta' } });
        PC.toast('Anuncio eliminado', { tipo: 'exito' });
      } else if (accion === 'bloquear' || accion === 'desbloquear') {
        const bloquear = accion === 'bloquear';
        if (bloquear && !confirm('¿Bloquear a este usuario? Se retirarán todos sus anuncios activos y no podrá entrar.')) return;
        await PC.api('/api/admin/usuarios/' + b.dataset.usuario, { metodo: 'PATCH', datos: { bloqueado: bloquear } });
        if (b.dataset.denuncia) await PC.api('/api/admin/denuncias/' + b.dataset.denuncia, { metodo: 'PATCH', datos: { situacion: 'resuelta' } });
        PC.toast(bloquear ? 'Usuario bloqueado' : 'Usuario desbloqueado', { tipo: 'exito' });
      } else if (accion === 'descartar') {
        await PC.api('/api/admin/denuncias/' + b.dataset.denuncia, { metodo: 'PATCH', datos: { situacion: 'descartada' } });
        PC.toast('Denuncia descartada');
      } else if (accion === 'renombrar') {
        const nuevo = prompt('Nuevo nombre de la categoría:', b.dataset.nombre);
        if (!nuevo || nuevo.trim() === b.dataset.nombre) return;
        await PC.api('/api/admin/categorias/' + b.dataset.cat, { metodo: 'PUT', datos: { nombre: nuevo.trim() } });
        PC.toast('Categoría renombrada', { tipo: 'exito' });
      } else if (accion === 'borrar-cat') {
        if (!confirm('¿Borrar esta categoría?')) return;
        await PC.api('/api/admin/categorias/' + b.dataset.cat, { metodo: 'DELETE' });
        PC.toast('Categoría borrada');
      }
      await pintarCifras();
      ir(seccion);
    } catch (err) { PC.error(err); }
  });

  // Tiempo real: nuevas denuncias
  if (PC.socket) PC.socket.on('denuncia:nueva', (d) => {
    PC.toast(`Nueva denuncia sobre «${d.titulo}»`, { tipo: 'error', enlace: '/admin.html#denuncias' });
    pintarCifras();
    if (seccion === 'denuncias' || seccion === 'resumen') ir(seccion);
  });

  await pintarCifras();
  ir(seccion);
})();
