// Inicio de sesión y registro con validación en cliente (la del servidor se aplica igualmente)
'use strict';

(async () => {
  const yo = await PC.listo;
  const siguiente = (() => {
    const n = PC.param('next');
    // Solo rutas internas: "//otra-web.com" o "/\\otra-web.com" llevarían a otro dominio
    return n && /^\/(?![\/\\])/.test(n) ? n : '/';
  })();
  if (yo) { location.replace(siguiente); return; }

  // ---------- Reglas de validación ----------
  const reglasRegistro = {
    nombre: (v) => (PC.validar.longitud(v, 3, 60) ? '' : 'El nombre debe tener entre 3 y 60 caracteres'),
    email: (v) => (!PC.validar.email(v) ? 'Introduce un correo válido' : !PC.validar.emailUni(v) ? 'Solo se admiten correos @usp.ceu.es o @ceu.es' : ''),
    grado: (v) => (v ? '' : 'Selecciona tu grado'),
    password: (v) => (PC.validar.password(v) ? '' : 'Mínimo 8 caracteres, con letras y números'),
    password2: (v, f) => (v && v === f.password.value ? '' : 'Las contraseñas no coinciden'),
    terminos: (_v, f) => (f.terminos.checked ? '' : 'Debes aceptar los términos'),
  };
  const reglasLogin = {
    email: (v) => (PC.validar.email(v) ? '' : 'Introduce un correo válido'),
    password: (v) => (v ? '' : 'Introduce tu contraseña'),
  };

  function validarFormulario(form, reglas) {
    let ok = true; let primero = null;
    for (const [nombre, regla] of Object.entries(reglas)) {
      const input = form.elements[nombre];
      const msg = regla(input.value, form);
      PC.marcarCampo(input, msg);
      if (msg) { ok = false; primero = primero || input; }
    }
    if (primero) primero.focus();
    return ok;
  }

  // Validación mientras se escribe (al salir de cada campo y, si ya tenía error, en cada tecla)
  function validacionEnVivo(form, reglas) {
    Object.entries(reglas).forEach(([nombre, regla]) => {
      const input = form.elements[nombre];
      const comprobar = () => PC.marcarCampo(input, regla(input.value, form));
      input.addEventListener('blur', () => { if (input.value || input.type === 'checkbox') comprobar(); });
      input.addEventListener('input', () => { if (input.getAttribute('aria-invalid') === 'true') comprobar(); });
      input.addEventListener('change', () => { if (input.type === 'checkbox' || input.tagName === 'SELECT') comprobar(); });
    });
  }

  function mostrarAlerta(id, msg) {
    const a = document.getElementById(id);
    a.textContent = msg || '';
    a.hidden = !msg;
  }

  // ---------- Login ----------
  const fLogin = document.getElementById('form-login');
  validacionEnVivo(fLogin, reglasLogin);
  fLogin.addEventListener('submit', async (e) => {
    e.preventDefault();
    mostrarAlerta('alerta-login', '');
    if (!validarFormulario(fLogin, reglasLogin)) return;
    const boton = fLogin.querySelector('button[type="submit"]');
    boton.disabled = true; boton.textContent = 'Entrando…';
    try {
      await PC.api('/api/auth/login', { metodo: 'POST', datos: { email: fLogin.email.value, password: fLogin.password.value } });
      location.href = siguiente;
    } catch (err) {
      mostrarAlerta('alerta-login', err.message);
      PC.erroresServidor(fLogin, err);
      boton.disabled = false; boton.textContent = 'Entrar';
    }
  });

  // ---------- Registro ----------
  const fReg = document.getElementById('form-registro');
  validacionEnVivo(fReg, reglasRegistro);
  fReg.addEventListener('submit', async (e) => {
    e.preventDefault();
    mostrarAlerta('alerta-registro', '');
    if (!validarFormulario(fReg, reglasRegistro)) return;
    const boton = fReg.querySelector('button[type="submit"]');
    boton.disabled = true; boton.textContent = 'Creando cuenta…';
    const datos = Object.fromEntries(new FormData(fReg));
    datos.terminos = fReg.terminos.checked;
    try {
      await PC.api('/api/auth/registro', { metodo: 'POST', datos });
      location.href = siguiente === '/' ? '/perfil.html' : siguiente;
    } catch (err) {
      mostrarAlerta('alerta-registro', err.message);
      PC.erroresServidor(fReg, err);
      boton.disabled = false; boton.textContent = 'Crear cuenta';
    }
  });

  document.getElementById('olvido').addEventListener('click', (e) => {
    e.preventDefault();
    PC.toast('La recuperación automática de contraseña aún no está disponible. Escríbenos desde la página de Contacto y te ayudamos.', { duracion: 8000 });
  });

  if (location.hash === '#registro') document.getElementById('reg-nombre').focus();
})();
