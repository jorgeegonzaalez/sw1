// Chat en tiempo real entre comprador y vendedor (Socket.IO)
'use strict';

(async () => {
  const yo = await PC.listo;
  if (!yo) return; // el servidor ya redirige a login
  const chat = document.getElementById('chat');
  const lista = document.getElementById('conversaciones');
  const panel = document.getElementById('panel-chat');
  const buscar = document.getElementById('buscar-conv');
  let conversaciones = [];
  let actual = null; // { id, otro, producto, mensajes }
  let temporizadorEscribiendo = null;

  async function cargarLista() {
    try {
      conversaciones = await PC.api('/api/conversaciones');
      pintarLista();
      PC.contador('mensajes', conversaciones.reduce((s, c) => s + c.sin_leer, 0));
    } catch (err) { lista.innerHTML = '<li class="vacio">No se han podido cargar las conversaciones.</li>'; PC.error(err); }
  }

  function pintarLista() {
    const filtro = buscar.value.trim().toLowerCase();
    const visibles = conversaciones.filter((c) => !filtro || c.otro_nombre.toLowerCase().includes(filtro) || c.titulo.toLowerCase().includes(filtro));
    if (!visibles.length) {
      lista.innerHTML = `<li class="vacio peque">${conversaciones.length ? 'Ninguna conversación coincide.' : 'Aún no tienes conversaciones. Abre un anuncio y pulsa «Chat con el vendedor».'}</li>`;
      return;
    }
    lista.innerHTML = visibles.map((c) => `
      <li><button type="button" data-id="${c.id}" aria-current="${actual && actual.id === c.id}">
        <span class="avatar" aria-hidden="true">${PC.esc(PC.iniciales(c.otro_nombre))}</span>
        <span class="info">
          <strong><span>${PC.esc(c.otro_nombre)}</span>${c.sin_leer ? `<span class="contador" data-n="${c.sin_leer}">${c.sin_leer}</span>` : ''}</strong>
          <span>${PC.esc(c.titulo)}</span>
          <span>${c.ultimo ? PC.esc(c.ultimo) : '<em>Sin mensajes todavía</em>'}</span>
        </span></button></li>`).join('');
  }

  function burbuja(m) {
    const mia = m.emisorId === yo.id;
    return `<div class="burbuja ${mia ? 'mia' : ''}"><span class="sr-only">${mia ? 'Tú' : PC.esc(actual.otro.nombre)}:</span>${PC.esc(m.texto)}<time datetime="${new Date(m.creado_en).toISOString()}">${PC.hora(m.creado_en)}</time></div>`;
  }

  async function abrir(id) {
    try {
      const datos = await PC.api(`/api/conversaciones/${id}/mensajes`);
      actual = datos;
      history.replaceState(null, '', '/mensajes.html?c=' + id);
      const conv = conversaciones.find((c) => c.id === id);
      if (conv) conv.sin_leer = 0;
      PC.contador('mensajes', conversaciones.reduce((s, c) => s + c.sin_leer, 0));
      pintarLista();
      panel.innerHTML = `
        <div class="cabeza">
          <button type="button" class="boton borde pequeno volver-lista" id="volver" aria-label="Volver a la lista">‹</button>
          <img src="${PC.esc(datos.producto.imagen)}" alt="">
          <div style="flex:1;min-width:0">
            <strong>${PC.esc(datos.otro.nombre)}</strong> · ${PC.esc(datos.producto.titulo)}
            <div class="estado ${datos.otro.en_linea ? 'online' : ''}" id="estado-otro">${datos.otro.en_linea ? '● En línea' : 'Desconectado'}</div>
          </div>
          <a class="boton borde pequeno" href="/producto.html?id=${datos.producto.id}">Ver anuncio</a>
        </div>
        <div class="mensajes" id="lista-mensajes" aria-live="polite" aria-label="Mensajes">${datos.mensajes.length ? datos.mensajes.map(burbuja).join('') : '<p class="vacio peque">Escribe el primer mensaje.</p>'}</div>
        <div class="escribiendo" id="escribiendo" aria-live="polite"></div>
        <form class="enviar-chat" id="form-chat" novalidate>
          <label class="sr-only" for="texto-chat">Escribe un mensaje</label>
          <input id="texto-chat" type="text" maxlength="500" placeholder="Escribe un mensaje..." autocomplete="off">
          <button class="boton oscuro" type="submit">Enviar</button>
        </form>`;
      chat.classList.add('viendo-chat');
      bajar();
      PC.socket.emit('chat:unirse', id, (r) => { if (!r.ok) PC.toast(r.error, { tipo: 'error' }); });
      document.getElementById('volver').addEventListener('click', () => chat.classList.remove('viendo-chat'));
      const formChat = document.getElementById('form-chat');
      const input = document.getElementById('texto-chat');
      input.focus();
      input.addEventListener('input', () => PC.socket.emit('chat:escribiendo', id));
      formChat.addEventListener('submit', (e) => {
        e.preventDefault();
        const texto = input.value.trim();
        if (!texto) return; // validación en cliente: no enviamos mensajes vacíos
        if (texto.length > 500) return PC.toast('Máximo 500 caracteres', { tipo: 'error' });
        const boton = formChat.querySelector('button');
        boton.disabled = true;
        // El mensaje viaja por Socket.IO; el servidor lo valida, lo guarda y lo reenvía a los dos
        PC.socket.timeout(5000).emit('chat:mensaje', { conversacionId: id, texto }, (err, r) => {
          boton.disabled = false;
          if (err) return PC.toast('No se ha podido enviar: sin respuesta del servidor', { tipo: 'error' });
          if (!r.ok) return PC.toast(r.error, { tipo: 'error' });
          input.value = '';
          input.focus();
        });
      });
    } catch (err) { PC.error(err); }
  }

  function bajar() {
    const l = document.getElementById('lista-mensajes');
    if (l) l.scrollTop = l.scrollHeight;
  }

  lista.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-id]');
    if (b) abrir(Number(b.dataset.id));
  });
  buscar.addEventListener('input', pintarLista);

  // ---------- Eventos en tiempo real ----------
  PC.socket.on('chat:mensaje', (m) => {
    if (!actual || m.conversacionId !== actual.id) return;
    const l = document.getElementById('lista-mensajes');
    const vacio = l.querySelector('.vacio');
    if (vacio) vacio.remove();
    l.insertAdjacentHTML('beforeend', burbuja(m));
    document.getElementById('escribiendo').textContent = '';
    bajar();
    if (m.emisorId !== yo.id) PC.socket.emit('chat:leido', actual.id);
    const c = conversaciones.find((x) => x.id === m.conversacionId);
    if (c) { c.ultimo = m.texto; conversaciones = [c, ...conversaciones.filter((x) => x !== c)]; pintarLista(); }
  });
  PC.socket.on('chat:notificacion', (m) => {
    if (actual && m.conversacionId === actual.id) return; // ya se ve en pantalla
    const c = conversaciones.find((x) => x.id === m.conversacionId);
    if (c) { c.sin_leer += 1; c.ultimo = m.texto; conversaciones = [c, ...conversaciones.filter((x) => x !== c)]; pintarLista(); }
    else cargarLista(); // conversación nueva
    PC.sumarContador('mensajes');
    PC.toast(`Mensaje de ${m.emisor}: ${m.texto.slice(0, 60)}`);
  });
  PC.socket.on('chat:escribiendo', ({ conversacionId, nombre }) => {
    if (!actual || conversacionId !== actual.id) return;
    const el = document.getElementById('escribiendo');
    el.textContent = `${nombre} está escribiendo…`;
    clearTimeout(temporizadorEscribiendo);
    temporizadorEscribiendo = setTimeout(() => { el.textContent = ''; }, 2500);
  });
  PC.socket.on('usuario:estado', ({ usuarioId, enLinea }) => {
    if (actual && actual.otro.id === usuarioId) {
      const el = document.getElementById('estado-otro');
      el.textContent = enLinea ? '● En línea' : 'Desconectado';
      el.classList.toggle('online', enLinea);
    }
  });
  PC.socket.on('connect', () => { if (actual) PC.socket.emit('chat:unirse', actual.id); });

  await cargarLista();
  const inicial = Number(PC.param('c'));
  if (inicial) abrir(inicial);
  else if (conversaciones.length && window.matchMedia('(min-width: 861px)').matches) abrir(conversaciones[0].id);
})();
