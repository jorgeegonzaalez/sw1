// Catálogo: búsqueda, filtros, orden y paginación. El estado se guarda en la URL
// (así se puede compartir o volver atrás con el navegador).
'use strict';

(async () => {
  await PC.listo;
  const form = document.getElementById('form-filtros');
  const resultados = document.getElementById('resultados');
  const titulo = document.getElementById('titulo-resultados');
  const paginacion = document.getElementById('paginacion');
  const orden = document.getElementById('orden');

  // En móvil los filtros empiezan plegados
  if (window.matchMedia('(max-width: 1024px)').matches) document.getElementById('desplegable-filtros').open = false;

  try {
    const categorias = await PC.api('/api/categorias');
    document.getElementById('filtro-categorias').innerHTML = categorias.map((c) =>
      `<label class="check"><input type="checkbox" name="categoria" value="${PC.esc(c.slug)}"> ${PC.esc(c.nombre)} <span class="texto-suave peque">(${c.total})</span></label>`).join('<br>');
  } catch (err) { PC.error(err); }

  // URL -> formulario
  function leerURL() {
    const p = new URLSearchParams(location.search);
    form.q.value = p.get('q') || '';
    const cats = (p.get('categoria') || '').split(',');
    form.querySelectorAll('input[name="categoria"]').forEach((c) => { c.checked = cats.includes(c.value); });
    const tipo = p.get('tipo') || '';
    form.querySelectorAll('input[name="tipo"]').forEach((r) => { r.checked = r.value === tipo; });
    form.min.value = p.get('min') || '';
    form.max.value = p.get('max') || '';
    form.estado.value = p.get('estado') || '';
    orden.value = p.get('orden') || 'recientes';
    return Number(p.get('pagina')) || 1;
  }

  // Formulario -> parámetros de búsqueda
  function parametros(pagina) {
    const p = new URLSearchParams();
    if (form.q.value.trim()) p.set('q', form.q.value.trim());
    const cats = [...form.querySelectorAll('input[name="categoria"]:checked')].map((c) => c.value);
    if (cats.length) p.set('categoria', cats.join(','));
    const tipo = form.querySelector('input[name="tipo"]:checked');
    if (tipo && tipo.value) p.set('tipo', tipo.value);
    if (form.min.value) p.set('min', form.min.value);
    if (form.max.value) p.set('max', form.max.value);
    if (form.estado.value) p.set('estado', form.estado.value);
    if (orden.value !== 'recientes') p.set('orden', orden.value);
    if (pagina > 1) p.set('pagina', pagina);
    return p;
  }

  async function buscar(pagina = 1, { empujarHistorial = true } = {}) {
    // Validación sencilla de los precios
    const min = Number(form.min.value); const max = Number(form.max.value);
    if (form.min.value && form.max.value && min > max) {
      PC.toast('El precio mínimo no puede ser mayor que el máximo', { tipo: 'error' });
      return;
    }
    const p = parametros(pagina);
    if (empujarHistorial) history.pushState(null, '', '/catalogo.html' + (p.toString() ? '?' + p : ''));
    resultados.innerHTML = '<p class="cargando">Buscando…</p>';
    try {
      const datos = await PC.api('/api/productos?porPagina=9&' + p);
      const q = form.q.value.trim();
      titulo.textContent = `${datos.total} ${datos.total === 1 ? 'resultado' : 'resultados'}${q ? ` para «${q}»` : ''}`;
      resultados.innerHTML = datos.productos.length
        ? datos.productos.map(PC.tarjeta).join('')
        : '<div class="vacio" style="grid-column:1/-1"><span class="icono" aria-hidden="true">🔍</span>No hay productos con esos filtros. Prueba a quitar alguno.</div>';
      pintarPaginacion(datos.pagina, datos.paginas);
      PC.tickCuentasAtras();
    } catch (err) {
      resultados.innerHTML = '<p class="alerta error">No se han podido cargar los productos.</p>';
      PC.error(err);
    }
  }

  function pintarPaginacion(actual, total) {
    if (total <= 1) { paginacion.innerHTML = ''; return; }
    let html = `<button type="button" data-pagina="${actual - 1}" ${actual === 1 ? 'disabled' : ''} aria-label="Página anterior">‹</button>`;
    for (let i = 1; i <= total; i++) {
      html += `<button type="button" data-pagina="${i}" ${i === actual ? 'aria-current="page"' : ''} aria-label="Página ${i}">${i}</button>`;
    }
    html += `<button type="button" data-pagina="${actual + 1}" ${actual === total ? 'disabled' : ''} aria-label="Página siguiente">›</button>`;
    paginacion.innerHTML = html;
  }

  paginacion.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-pagina]');
    if (!b || b.disabled) return;
    buscar(Number(b.dataset.pagina));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); buscar(1); });
  form.addEventListener('reset', () => setTimeout(() => { form.q.value = ''; buscar(1); }, 0));
  orden.addEventListener('change', () => buscar(1));
  // El buscador de la cabecera también filtra sin recargar
  const busc = document.querySelector('.buscador');
  busc.addEventListener('submit', (e) => { e.preventDefault(); form.q.value = busc.q.value; buscar(1); });
  window.addEventListener('popstate', () => buscar(leerURL(), { empujarHistorial: false }));

  buscar(leerURL(), { empujarHistorial: false });
  PC.escucharTarjetas();
})();
