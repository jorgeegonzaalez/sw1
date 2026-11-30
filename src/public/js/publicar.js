// Publicar / editar producto: fotos con previsualización, vista previa en directo,
// validación en cliente y envío con FormData (multipart) a la API.
'use strict';

(async () => {
  await PC.listo;
  const form = document.getElementById('form-producto');
  const inputFotos = document.getElementById('input-fotos');
  const huecos = document.getElementById('fotos');
  const previa = document.getElementById('previa');
  const campoFin = document.getElementById('campo-fin');
  const alerta = document.getElementById('alerta-producto');
  const idEditar = Number(PC.param('editar')) || null;
  const MAX_FOTOS = 5;
  const MAX_BYTES = 2 * 1024 * 1024;
  let fotos = []; // { file, url }
  let categorias = [];

  // Fecha mínima / por defecto para el fin de la subasta
  const aLocal = (ms) => { const d = new Date(ms); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  form.termina_en.min = aLocal(Date.now() + 15 * 60 * 1000);
  form.termina_en.value = aLocal(Date.now() + 3 * 24 * 3600 * 1000);

  try {
    categorias = await PC.api('/api/categorias');
    form.categoria_id.insertAdjacentHTML('beforeend', categorias.map((c) => `<option value="${c.id}">${PC.esc(c.nombre)}</option>`).join(''));
  } catch (err) { PC.error(err); }

  // ---------- Modo edición ----------
  if (idEditar) {
    document.getElementById('titulo-publicar').textContent = 'Editar anuncio';
    document.title = 'Editar anuncio · PujaCampus';
    document.getElementById('boton-publicar').textContent = 'Guardar cambios';
    try {
      const p = await PC.api('/api/productos/' + idEditar);
      if (!p.es_mio) throw new Error('Solo puedes editar tus propios anuncios');
      form.titulo.value = p.titulo;
      form.descripcion.value = p.descripcion;
      form.categoria_id.value = p.categoria_id;
      form.estado.value = p.estado;
      form.querySelector(`input[name="tipo"][value="${p.tipo}"]`).checked = true;
      form.precio_salida.value = p.precio_salida;
      if (p.termina_en) form.termina_en.value = aLocal(p.termina_en);
      document.querySelector('.ayuda.peque').textContent = 'Si subes fotos nuevas sustituirán a las actuales.';
    } catch (err) {
      alerta.textContent = err.message; alerta.hidden = false;
      form.querySelector('#boton-publicar').disabled = true;
    }
  }

  // ---------- Fotos ----------
  function pintarFotos() {
    huecos.innerHTML = fotos.map((f, i) => `<div class="foto-hueco"><img src="${f.url}" alt="Foto ${i + 1}"><button type="button" class="quitar" data-i="${i}" aria-label="Quitar foto ${i + 1}">×</button></div>`).join('')
      + (fotos.length < MAX_FOTOS ? '<label class="foto-hueco" for="input-fotos">+ Añadir</label>' : '')
      + '<div class="foto-hueco" aria-hidden="true"></div>'.repeat(Math.max(0, MAX_FOTOS - fotos.length - 1));
    actualizarPrevia();
  }
  inputFotos.addEventListener('change', () => {
    for (const file of inputFotos.files) {
      if (fotos.length >= MAX_FOTOS) { PC.toast(`Máximo ${MAX_FOTOS} fotos`, { tipo: 'error' }); break; }
      if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) { PC.toast(`«${file.name}» no es una imagen válida`, { tipo: 'error' }); continue; }
      if (file.size > MAX_BYTES) { PC.toast(`«${file.name}» ocupa más de 2 MB`, { tipo: 'error' }); continue; }
      fotos.push({ file, url: URL.createObjectURL(file) });
    }
    inputFotos.value = '';
    pintarFotos();
  });
  huecos.addEventListener('click', (e) => {
    const b = e.target.closest('.quitar');
    if (!b) return;
    URL.revokeObjectURL(fotos[b.dataset.i].url);
    fotos.splice(Number(b.dataset.i), 1);
    pintarFotos();
  });

  // ---------- Tipo de venta ----------
  function actualizarTipo() {
    const subasta = form.tipo.value === 'subasta';
    campoFin.hidden = !subasta;
    document.getElementById('etiqueta-precio').textContent = subasta ? 'Precio de salida (€)' : 'Precio (€)';
    actualizarPrevia();
  }
  form.querySelectorAll('input[name="tipo"]').forEach((r) => r.addEventListener('change', actualizarTipo));

  // ---------- Contadores de caracteres ----------
  document.querySelectorAll('.contador-caracteres').forEach((c) => {
    const input = document.getElementById(c.dataset.para);
    const act = () => { c.textContent = `${input.value.length} / ${input.maxLength}`; };
    input.addEventListener('input', act); act();
  });

  // ---------- Vista previa en directo ----------
  function actualizarPrevia() {
    const cat = categorias.find((c) => String(c.id) === form.categoria_id.value);
    const precio = Number(String(form.precio_salida.value).replace(',', '.'));
    const termina = new Date(form.termina_en.value).getTime();
    previa.innerHTML = PC.tarjeta({
      id: 0,
      titulo: form.titulo.value.trim() || 'Tu título aparecerá aquí',
      tipo: form.tipo.value,
      precio_actual: Number.isFinite(precio) && precio > 0 ? precio : 0,
      num_pujas: 0,
      termina_en: Number.isFinite(termina) ? termina : Date.now(),
      creado_en: Date.now(),
      categoria: cat ? cat.nombre : 'Categoría',
      estado: form.estado.value,
      imagen: fotos[0] ? fotos[0].url : `/img/categorias/${cat ? cat.slug : 'otros'}.svg`,
    });
    previa.querySelector('a').removeAttribute('href');
    previa.querySelector('img').addEventListener('error', (e) => { e.target.src = '/img/categorias/otros.svg'; }, { once: true });
    PC.tickCuentasAtras();
  }
  form.addEventListener('input', actualizarPrevia);
  form.addEventListener('change', actualizarPrevia);

  // ---------- Validación ----------
  const reglas = {
    titulo: (v) => (PC.validar.longitud(v, 5, 80) ? '' : 'El título debe tener entre 5 y 80 caracteres'),
    descripcion: (v) => (PC.validar.longitud(v, 20, 1000) ? '' : 'La descripción debe tener entre 20 y 1000 caracteres'),
    categoria_id: (v) => (v ? '' : 'Selecciona una categoría'),
    precio_salida: (v) => { const n = Number(String(v).replace(',', '.')); return v && n >= 1 && n <= 5000 ? '' : 'El precio debe estar entre 1 € y 5000 €'; },
    termina_en: (v) => {
      if (form.tipo.value !== 'subasta') return '';
      const t = new Date(v).getTime();
      if (!v || Number.isNaN(t)) return 'Indica cuándo termina la subasta';
      if (t < Date.now() + 10 * 60 * 1000) return 'La subasta debe durar al menos 10 minutos';
      if (t > Date.now() + 30 * 24 * 3600 * 1000) return 'Máximo 30 días';
      return '';
    },
  };
  Object.entries(reglas).forEach(([n, regla]) => {
    const input = form.elements[n];
    input.addEventListener('blur', () => { if (input.value) PC.marcarCampo(input, regla(input.value)); });
    input.addEventListener('input', () => { if (input.getAttribute('aria-invalid') === 'true') PC.marcarCampo(input, regla(input.value)); });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alerta.hidden = true;
    let primero = null;
    Object.entries(reglas).forEach(([n, regla]) => {
      const msg = regla(form.elements[n].value);
      PC.marcarCampo(form.elements[n], msg);
      if (msg && !primero) primero = form.elements[n];
    });
    if (primero) { primero.focus(); return; }

    const fd = new FormData();
    ['titulo', 'descripcion', 'categoria_id', 'estado', 'precio_salida'].forEach((n) => fd.append(n, form.elements[n].value));
    fd.append('tipo', form.tipo.value);
    if (form.tipo.value === 'subasta') fd.append('termina_en', new Date(form.termina_en.value).toISOString());
    fotos.forEach((f) => fd.append('fotos', f.file));

    const boton = document.getElementById('boton-publicar');
    boton.disabled = true;
    try {
      const p = await PC.api(idEditar ? '/api/productos/' + idEditar : '/api/productos', { metodo: idEditar ? 'PUT' : 'POST', formData: fd });
      location.href = '/producto.html?id=' + p.id;
    } catch (err) {
      alerta.textContent = err.message; alerta.hidden = false;
      PC.erroresServidor(form, err);
      alerta.scrollIntoView({ behavior: 'smooth', block: 'center' });
      boton.disabled = false;
    }
  });

  pintarFotos();
  actualizarTipo();
})();
