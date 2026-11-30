// Página de inicio: categorías, subastas en directo y últimos anuncios
'use strict';

(async () => {
  await PC.listo;
  const cats = document.getElementById('lista-categorias');
  const directo = document.getElementById('subastas-directo');
  const ultimos = document.getElementById('ultimos');

  try {
    const [categorias, subastas, recientes] = await Promise.all([
      PC.api('/api/categorias'),
      PC.api('/api/productos?tipo=subasta&orden=terminan&porPagina=4'),
      PC.api('/api/productos?orden=recientes&porPagina=8'),
    ]);

    cats.innerHTML = categorias.map((c) => `
      <a class="chip-categoria" href="/catalogo.html?categoria=${encodeURIComponent(c.slug)}">
        <img src="/img/categorias/${PC.esc(c.slug)}.svg" alt="">
        ${PC.esc(c.nombre)} <small>${c.total}</small></a>`).join('');

    // Categorías nuevas sin icono propio: usamos el genérico (sin onerror en línea, que la CSP bloquea)
    cats.querySelectorAll('img').forEach((im) => im.addEventListener('error', () => { im.src = '/img/categorias/otros.svg'; }, { once: true }));

    directo.innerHTML = subastas.productos.length
      ? subastas.productos.map(PC.tarjeta).join('')
      : '<p class="vacio">Ahora mismo no hay subastas activas.</p>';

    // En "últimos anuncios" no repetimos las subastas que ya salen arriba
    const vistos = new Set(subastas.productos.map((p) => p.id));
    const lista = recientes.productos.filter((p) => !vistos.has(p.id)).slice(0, 4);
    ultimos.innerHTML = lista.length ? lista.map(PC.tarjeta).join('') : '<p class="vacio">Todavía no hay anuncios.</p>';

    const total = categorias.reduce((s, c) => s + c.total, 0);
    document.querySelector('[data-cifra="anuncios"]').textContent = total;
    document.querySelector('[data-cifra="subastas"]').textContent = subastas.total;
    PC.tickCuentasAtras();
  } catch (err) {
    [cats, directo, ultimos].forEach((el) => { el.innerHTML = '<p class="alerta error">No se han podido cargar los productos. Recarga la página.</p>'; });
    PC.error(err);
  }

  // Tiempo real: precios de las tarjetas
  PC.escucharTarjetas();
})();
