// Detalle de producto: galería, pujas en tiempo real (Socket.IO), compra, favoritos, chat y denuncias
'use strict';

(async () => {
  const yo = await PC.listo;
  const cont = document.getElementById('producto');
  const id = Number(PC.param('id'));
  let p;

  if (!id) { cont.innerHTML = '<p class="alerta error">Falta el identificador del producto.</p>'; return; }

  try {
    p = await PC.api('/api/productos/' + id);
  } catch (err) {
    cont.innerHTML = `<div class="vacio"><span class="icono" aria-hidden="true">🫥</span>${PC.esc(err.message)}<br><a class="boton borde" style="margin-top:1rem" href="/catalogo.html">Volver al catálogo</a></div>`;
    return;
  }

  document.title = `${p.titulo} · PujaCampus`;
  document.getElementById('migas').insertAdjacentHTML('beforeend',
    `<li><a href="/catalogo.html?categoria=${PC.esc(p.categoria_slug)}">${PC.esc(p.categoria)}</a></li><li aria-current="page">${PC.esc(p.titulo)}</li>`);

  const subasta = p.tipo === 'subasta';
  const activo = p.situacion === 'activo' && (!subasta || p.termina_en > Date.now());

  cont.innerHTML = `
    <div class="detalle">
        <div class="galeria">
          <div class="principal"><img id="foto-principal" src="${PC.esc(p.imagenes[0])}" alt="Foto de ${PC.esc(p.titulo)}"></div>
          ${p.imagenes.length > 1 ? `<div class="miniaturas">${p.imagenes.map((src, i) =>
            `<button type="button" data-src="${PC.esc(src)}" aria-pressed="${i === 0}" aria-label="Ver foto ${i + 1}"><img src="${PC.esc(src)}" alt=""></button>`).join('')}</div>` : ''}
        </div>
        <section class="seccion descripcion" aria-labelledby="titulo-desc">
          <h2 id="titulo-desc">Descripción</h2>
          <p style="white-space:pre-line">${PC.esc(p.descripcion)}</p>
          <p class="texto-suave peque">Publicado el ${PC.fecha(p.creado_en)} · Categoría: ${PC.esc(p.categoria)}</p>
        </section>

      <div class="info-producto">
        <div class="fila">
          <span class="chip ${subasta ? 'subasta' : 'fijo'}">${subasta ? 'Subasta' : 'Precio fijo'}</span>
          <span class="chip">${PC.esc(PC.ESTADOS[p.estado])}</span>
          ${p.situacion !== 'activo' ? `<span class="chip vendido">${p.situacion === 'vendido' ? 'Vendido' : 'Terminado'}</span>` : ''}
        </div>
        <h1 style="margin-top:.6rem">${PC.esc(p.titulo)}</h1>
        <div class="vendedor-fila">
          <span class="avatar mediano" aria-hidden="true">${PC.esc(PC.iniciales(p.vendedor.nombre))}</span>
          <div>
            <strong>${PC.esc(p.vendedor.nombre)}</strong>
            ${p.vendedor.valoracion.total ? ` · ${PC.estrellas(p.vendedor.valoracion.media)} ${String(p.vendedor.valoracion.media).replace('.', ',')} (${p.vendedor.valoracion.total} ${p.vendedor.valoracion.total === 1 ? 'valoración' : 'valoraciones'})` : ' · <span class="texto-suave">sin valoraciones</span>'}
            <br><a href="/perfil.html?id=${p.vendedor.id}">Ver perfil del vendedor</a>
          </div>
        </div>
        <div class="caja caja-puja" id="caja-compra" aria-live="polite"></div>
        <div class="acciones-producto" id="acciones"></div>
        ${subasta ? `
        <section aria-labelledby="titulo-historial">
          <div class="titulo-seccion"><h2 id="titulo-historial" style="font-size:1.25rem">Historial de pujas</h2>${activo ? '<span class="en-directo">en directo</span>' : ''}</div>
          <div class="tabla-scroll"><table class="tabla">
            <thead><tr><th scope="col">Usuario</th><th scope="col">Puja</th><th scope="col">Cuándo</th></tr></thead>
            <tbody id="historial"></tbody>
          </table></div>
        </section>` : ''}
      </div>
    </div>`;

  // ---------- Galería ----------
  cont.querySelectorAll('.miniaturas button').forEach((b) => b.addEventListener('click', () => {
    document.getElementById('foto-principal').src = b.dataset.src;
    cont.querySelectorAll('.miniaturas button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }));

  // ---------- Caja de compra / puja ----------
  const caja = document.getElementById('caja-compra');
  const historial = document.getElementById('historial');

  function filaPuja(b, nueva) {
    return `<tr class="${nueva ? 'nueva' : ''}"><td>${PC.esc(b.usuario)}</td><td><strong>${PC.euros(b.cantidad)}</strong></td><td data-hace="${b.creado_en}">${PC.hace(b.creado_en)}</td></tr>`;
  }
  function pintarHistorial() {
    if (!historial) return;
    historial.innerHTML = p.pujas.length ? p.pujas.map((b) => filaPuja(b)).join('') : '<tr><td colspan="3" class="texto-suave">Todavía no hay pujas. ¡Sé el primero!</td></tr>';
  }
  setInterval(() => document.querySelectorAll('[data-hace]').forEach((td) => { td.textContent = PC.hace(Number(td.dataset.hace)); }), 30000);

  function pintarCaja() {
    const terminada = p.situacion !== 'activo' || (subasta && p.termina_en <= Date.now());
    if (subasta) {
      let cuerpo;
      if (terminada) {
        const vendida = p.situacion === 'vendido' || p.num_pujas > 0;
        cuerpo = `<p class="alerta ${p.voy_ganando || p.lo_compre ? 'exito' : 'info'}" style="margin:1rem 0 0">
          ${p.voy_ganando || p.lo_compre ? '🎉 ¡Has ganado esta subasta! Escribe al vendedor para quedar.' : vendida ? 'La subasta ha terminado y se ha adjudicado al mayor postor.' : 'La subasta ha terminado sin pujas.'}</p>`;
      } else if (p.es_mio) {
        cuerpo = '<p class="alerta info" style="margin:1rem 0 0">Es tu anuncio: no puedes pujar, pero verás las pujas en directo.</p>';
      } else {
        cuerpo = `
          <form class="formulario-puja" id="form-puja" novalidate>
            <div class="campo" style="flex:1;margin:0">
              <label class="sr-only" for="cantidad">Tu puja en euros</label>
              <input id="cantidad" name="cantidad" type="number" step="0.5" min="${p.puja_minima}" max="10000" inputmode="decimal" placeholder="Tu puja (mín. ${PC.euros(p.puja_minima)})">
            </div>
            <button class="boton primario" type="submit">Pujar</button>
          </form>
          <label class="check peque"><input type="checkbox" id="avisar" checked> Avisarme si alguien supera mi puja</label>`;
      }
      caja.innerHTML = `
        <span class="texto-suave peque">${terminada ? (p.num_pujas ? 'Precio final' : 'Precio de salida') : p.num_pujas ? 'Puja actual' : 'Precio de salida'}</span>
        <div class="importe" id="importe">${PC.euros(p.precio_actual)}</div>
        <div>${terminada ? `Terminó el ${PC.fechaHora(p.termina_en)}` : `Termina en <strong class="cuenta-atras" data-termina="${p.termina_en}">${PC.restante(p.termina_en)}</strong>`} · <span id="num-pujas">${p.num_pujas} ${p.num_pujas === 1 ? 'puja' : 'pujas'}</span></div>
        ${p.voy_ganando && !terminada ? '<p class="chip fijo" style="margin-top:.6rem">✔ Vas ganando</p>' : ''}
        ${cuerpo}`;
    } else {
      let cuerpo;
      if (terminada) cuerpo = `<p class="alerta ${p.lo_compre ? 'exito' : 'info'}" style="margin:1rem 0 0">${p.lo_compre ? '🎉 Lo has comprado. Escribe al vendedor para quedar.' : 'Este producto ya se ha vendido.'}</p>`;
      else if (p.es_mio) cuerpo = '<p class="alerta info" style="margin:1rem 0 0">Es tu anuncio.</p>';
      else cuerpo = '<button class="boton primario bloque" id="boton-comprar" style="margin-top:1rem">Comprar ya</button>';
      caja.innerHTML = `<span class="texto-suave peque">Precio</span><div class="importe">${PC.euros(p.precio_actual)}</div>${cuerpo}`;
    }
    PC.tickCuentasAtras();
    enlazarFormularios();
  }

  function enlazarFormularios() {
    const formPuja = document.getElementById('form-puja');
    if (formPuja) {
      formPuja.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!yo) return PC.irALogin();
        const input = formPuja.cantidad;
        const cantidad = Number(String(input.value).replace(',', '.'));
        // Validación en cliente
        if (!input.value || !Number.isFinite(cantidad)) return PC.marcarCampo(input, 'Escribe cuánto quieres pujar');
        if (cantidad < p.puja_minima) return PC.marcarCampo(input, `La puja mínima es ${PC.euros(p.puja_minima)}`);
        PC.marcarCampo(input, '');
        const boton = formPuja.querySelector('button');
        boton.disabled = true;
        try {
          await PC.api(`/api/productos/${p.id}/pujas`, { metodo: 'POST', datos: { cantidad, avisar: document.getElementById('avisar').checked } });
          p.voy_ganando = true;
          PC.toast(`¡Puja de ${PC.euros(cantidad)} registrada! Vas ganando.`, { tipo: 'exito' });
          input.value = '';
        } catch (err) {
          if (err.status === 401) return PC.irALogin();
          if (err.detalles && err.detalles.minima) { p.puja_minima = err.detalles.minima; }
          PC.marcarCampo(input, err.message);
        } finally { boton.disabled = false; }
      });
    }
    const comprar = document.getElementById('boton-comprar');
    if (comprar) {
      comprar.addEventListener('click', async () => {
        if (!yo) return PC.irALogin();
        if (!confirm(`¿Confirmas la compra de «${p.titulo}» por ${PC.euros(p.precio_actual)}? El vendedor recibirá un aviso.`)) return;
        try {
          await PC.api(`/api/productos/${p.id}/compra`, { metodo: 'POST' });
          p.situacion = 'vendido'; p.lo_compre = true;
          PC.toast('¡Compra realizada! Escribe al vendedor para quedar en el campus.', { tipo: 'exito' });
          pintarCaja();
        } catch (err) { PC.error(err); }
      });
    }
  }

  // ---------- Botones de acción ----------
  function pintarAcciones() {
    const acc = document.getElementById('acciones');
    if (p.es_mio) {
      const editable = p.situacion === 'activo' && p.num_pujas === 0;
      acc.innerHTML = `${editable ? `<a class="boton borde" href="/publicar.html?editar=${p.id}">Editar anuncio</a>` : ''}
        ${p.situacion !== 'vendido' ? '<button class="boton peligro" id="eliminar">Eliminar anuncio</button>' : ''}
        <a class="boton borde" href="/mensajes.html">Ver mensajes</a>`;
      const el = document.getElementById('eliminar');
      if (el) el.addEventListener('click', async () => {
        if (!confirm('¿Seguro que quieres eliminar este anuncio? No se puede deshacer.')) return;
        try { await PC.api('/api/productos/' + p.id, { metodo: 'DELETE' }); location.href = '/perfil.html'; } catch (err) { PC.error(err); }
      });
      return;
    }
    acc.innerHTML = `
      <button class="boton borde ${p.es_favorito ? 'activo-fav' : ''}" id="fav" aria-pressed="${p.es_favorito}">${p.es_favorito ? '♥ En favoritos' : '♡ Favorito'}</button>
      <button class="boton borde" id="chat">💬 Chat con el vendedor</button>
      <button class="boton borde" id="denunciar">⚑ Denunciar anuncio</button>
      ${yo && yo.rol === 'admin' ? '<button class="boton peligro" id="eliminar-admin">Eliminar (admin)</button>' : ''}`;

    document.getElementById('fav').addEventListener('click', async (e) => {
      if (!yo) return PC.irALogin();
      try {
        await PC.api(`/api/productos/${p.id}/favorito`, { metodo: p.es_favorito ? 'DELETE' : 'POST' });
        p.es_favorito = !p.es_favorito;
        e.currentTarget.classList.toggle('activo-fav', p.es_favorito);
        e.currentTarget.setAttribute('aria-pressed', String(p.es_favorito));
        e.currentTarget.textContent = p.es_favorito ? '♥ En favoritos' : '♡ Favorito';
        PC.toast(p.es_favorito ? 'Añadido a favoritos' : 'Quitado de favoritos');
      } catch (err) { PC.error(err); }
    });
    document.getElementById('chat').addEventListener('click', async () => {
      if (!yo) return PC.irALogin();
      try {
        const c = await PC.api('/api/conversaciones', { metodo: 'POST', datos: { productoId: p.id } });
        location.href = '/mensajes.html?c=' + c.id;
      } catch (err) { PC.error(err); }
    });
    document.getElementById('denunciar').addEventListener('click', () => {
      if (!yo) return PC.irALogin();
      document.getElementById('dialogo-denuncia').showModal();
    });
    const elAdmin = document.getElementById('eliminar-admin');
    if (elAdmin) elAdmin.addEventListener('click', async () => {
      if (!confirm('¿Eliminar este anuncio como administrador? Se avisará al vendedor.')) return;
      try { await PC.api('/api/productos/' + p.id, { metodo: 'DELETE' }); location.href = '/admin.html'; } catch (err) { PC.error(err); }
    });
  }

  // ---------- Denuncia ----------
  const dlg = document.getElementById('dialogo-denuncia');
  const formDen = document.getElementById('form-denuncia');
  dlg.querySelector('[data-cerrar]').addEventListener('click', () => dlg.close());
  formDen.addEventListener('submit', async (e) => {
    e.preventDefault();
    const extra = formDen.motivo.value.trim();
    const motivo = document.getElementById('motivo-tipo').value + (extra ? ': ' + extra : '');
    if (motivo.length > 200) return PC.marcarCampo(formDen.motivo, 'Máximo 200 caracteres en total');
    try {
      await PC.api(`/api/productos/${p.id}/denuncias`, { metodo: 'POST', datos: { motivo } });
      dlg.close(); formDen.reset();
      PC.toast('Denuncia enviada. Gracias por ayudarnos a mantener PujaCampus seguro.', { tipo: 'exito' });
    } catch (err) { dlg.close(); PC.error(err); }
  });

  pintarHistorial();
  pintarCaja();
  pintarAcciones();

  // ---------- Tiempo real ----------
  if (PC.socket) {
    const seguir = () => PC.socket.emit('producto:seguir', p.id);
    seguir();
    PC.socket.on('connect', seguir); // al reconectar volvemos a la sala
    PC.socket.on('puja:nueva', (ev) => {
      if (ev.productoId !== p.id) return;
      const esMia = !!yo && ev.usuarioId === yo.id;
      p.precio_actual = ev.cantidad;
      p.num_pujas = ev.numPujas;
      p.puja_minima = ev.minima;
      if (ev.termina_en) p.termina_en = ev.termina_en;
      if (!esMia) p.voy_ganando = false;
      p.pujas.unshift({ usuario: ev.usuario, cantidad: ev.cantidad, creado_en: ev.creado_en });
      if (historial) {
        if (p.pujas.length === 1) historial.innerHTML = '';
        historial.insertAdjacentHTML('afterbegin', filaPuja(p.pujas[0], true));
      }
      const valor = document.getElementById('cantidad') && document.getElementById('cantidad').value;
      pintarCaja();
      if (valor && document.getElementById('cantidad')) document.getElementById('cantidad').value = valor;
      const imp = document.getElementById('importe');
      if (imp) { imp.classList.remove('cambia'); void imp.offsetWidth; imp.classList.add('cambia'); }
      if (!esMia) PC.toast(`Nueva puja: ${PC.euros(ev.cantidad)}`, { duracion: 3000 });
      if (ev.prorrogada) PC.toast('Puja en el último momento: la subasta se alarga 2 minutos', { duracion: 4000 });
    });
    // Un administrador ha anulado pujas (usuario bloqueado): se recarga el detalle
    PC.socket.on('subasta:recalculada', (ev) => { if (ev.productoId === p.id) location.reload(); });
    PC.socket.on('producto:eliminado', (ev) => {
      if (ev.productoId !== p.id) return;
      PC.toast('Este anuncio se acaba de retirar', { tipo: 'error' });
      setTimeout(() => { location.href = '/catalogo.html'; }, 2500);
    });
    PC.socket.on('subasta:finalizada', (ev) => {
      if (ev.productoId !== p.id) return;
      p.situacion = ev.situacion;
      p.termina_en = Math.min(p.termina_en || Date.now(), Date.now());
      pintarCaja();
      document.querySelectorAll('.en-directo').forEach((x) => x.remove());
      PC.toast(ev.situacion === 'vendido' ? `¡Subasta terminada! Adjudicada por ${PC.euros(ev.precio)}` : 'La subasta ha terminado', { tipo: 'exito' });
    });
  }

  // Si la cuenta atrás llega a cero en pantalla, repintamos (el servidor confirma con "subasta:finalizada")
  if (subasta && activo) {
    const vigilar = setInterval(() => { if (p.termina_en <= Date.now()) { clearInterval(vigilar); pintarCaja(); } }, 1000);
  }
})();
