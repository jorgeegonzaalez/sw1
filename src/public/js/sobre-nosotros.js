// Formulario de contacto (validación en cliente + envío a la API)
'use strict';

(async () => {
  const yo = await PC.listo;
  const form = document.getElementById('form-contacto');
  const alerta = document.getElementById('alerta-contacto');
  if (yo) { form.nombre.value = yo.nombre; form.email.value = yo.email; }

  const contador = document.querySelector('[data-para="c-mensaje"]');
  form.mensaje.addEventListener('input', () => { contador.textContent = `${form.mensaje.value.length} / 1000`; });

  const reglas = {
    nombre: (v) => (PC.validar.longitud(v, 2, 60) ? '' : 'Escribe tu nombre (2-60 caracteres)'),
    email: (v) => (PC.validar.email(v) ? '' : 'Introduce un correo válido'),
    mensaje: (v) => (PC.validar.longitud(v, 10, 1000) ? '' : 'El mensaje debe tener entre 10 y 1000 caracteres'),
  };
  Object.entries(reglas).forEach(([n, r]) => form.elements[n].addEventListener('blur', () => { if (form.elements[n].value) PC.marcarCampo(form.elements[n], r(form.elements[n].value)); }));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alerta.innerHTML = '';
    let primero = null;
    Object.entries(reglas).forEach(([n, r]) => { const m = r(form.elements[n].value); PC.marcarCampo(form.elements[n], m); if (m && !primero) primero = form.elements[n]; });
    if (primero) return primero.focus();
    const boton = form.querySelector('button');
    boton.disabled = true;
    try {
      const r = await PC.api('/api/contacto', { metodo: 'POST', datos: Object.fromEntries(new FormData(form)) });
      alerta.innerHTML = `<p class="alerta exito">${PC.esc(r.mensaje)}</p>`;
      form.mensaje.value = ''; contador.textContent = '0 / 1000';
      form.querySelectorAll('.campo').forEach((c) => c.classList.remove('ok'));
    } catch (err) {
      alerta.innerHTML = `<p class="alerta error">${PC.esc(err.message)}</p>`;
      PC.erroresServidor(form, err);
    } finally { boton.disabled = false; }
  });

  if (location.hash === '#contacto') form.nombre.focus();
})();
