// Tests automáticos de PujaCampus (node:test, incluido en Node.js: no hace falta instalar nada más
// que socket.io-client). Arrancan el servidor de verdad en un puerto libre con una BD temporal
// y prueban la API REST y Socket.IO como lo haría el navegador.
//   cd src && npm test
'use strict';
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// BD y fotos en una carpeta temporal: los tests nunca tocan los datos reales
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'pujacampus-test-'));
process.env.DATA_DIR = TMP;
process.env.UPLOAD_DIR = path.join(TMP, 'uploads');
process.env.PORT = '0';
process.env.PRORROGA_MS = String(2 * 60 * 1000);
process.env.DESACTIVAR_LIMITES = '1'; // se reactivan solo en el test del limitador

const { server, cerrar } = require('../server');
const db = require('../db/database');
const subastas = require('../lib/subastas');
const { io: ioCliente } = require('socket.io-client');

let BASE;
before(async () => {
  if (!server.listening) await new Promise((r) => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await cerrar();
  fs.rmSync(TMP, { recursive: true, force: true });
});

// ---------- Utilidades: un "navegador" con su propia cookie de sesión ----------
function cliente() {
  let cookie = '';
  async function pedir(metodo, url, datos, { formData } = {}) {
    const headers = { Accept: 'application/json' };
    if (cookie) headers.Cookie = cookie;
    let body;
    if (formData) body = formData;
    else if (datos !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(datos); }
    const res = await fetch(BASE + url, { method: metodo, headers, body, redirect: 'manual' });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const texto = await res.text();
    let json = null;
    try { json = JSON.parse(texto); } catch { /* sin JSON */ }
    return { status: res.status, json, headers: res.headers };
  }
  return {
    get: (u) => pedir('GET', u),
    post: (u, d, o) => pedir('POST', u, d, o),
    put: (u, d, o) => pedir('PUT', u, d, o),
    patch: (u, d) => pedir('PATCH', u, d),
    del: (u) => pedir('DELETE', u),
    get cookie() { return cookie; },
  };
}

async function entrar(email, password = 'Demo1234') {
  const c = cliente();
  const r = await c.post('/api/auth/login', { email, password });
  assert.equal(r.status, 200, `login de ${email}: ${JSON.stringify(r.json)}`);
  c.usuario = r.json.usuario;
  return c;
}

const enMinutos = (m) => new Date(Date.now() + m * 60 * 1000).toISOString();

async function publicarSubasta(c, extra = {}) {
  const fd = new FormData();
  const datos = {
    titulo: 'Libro de pruebas automáticas', descripcion: 'Descripción suficientemente larga para pasar la validación.',
    categoria_id: '1', estado: 'buen-estado', tipo: 'subasta', precio_salida: '10', termina_en: enMinutos(60), ...extra,
  };
  Object.entries(datos).forEach(([k, v]) => fd.append(k, v));
  const r = await c.post('/api/productos', undefined, { formData: fd });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return r.json;
}

function conectarSocket(c) {
  return new Promise((resolve, reject) => {
    const s = ioCliente(BASE, { extraHeaders: c && c.cookie ? { Cookie: c.cookie } : {}, transports: ['websocket'], forceNew: true });
    s.once('connect', () => resolve(s));
    s.once('connect_error', reject);
  });
}
const esperarEvento = (s, evento, ms = 2000) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('No llegó el evento ' + evento)), ms);
  s.once(evento, (d) => { clearTimeout(t); resolve(d); });
});

// =====================================================================
describe('Autenticación', () => {
  test('el registro exige correo de la universidad', async () => {
    const r = await cliente().post('/api/auth/registro', {
      nombre: 'Ana Prueba', email: 'ana@gmail.com', grado: 'ADE', password: 'Clave1234', password2: 'Clave1234', terminos: true,
    });
    assert.equal(r.status, 422);
    assert.match(r.json.detalles.email, /universidad/);
  });

  test('registro correcto inicia sesión y /yo devuelve el usuario', async () => {
    const c = cliente();
    const r = await c.post('/api/auth/registro', {
      nombre: 'Ana Prueba', email: 'ana.prueba@usp.ceu.es', grado: 'ADE', password: 'Clave1234', password2: 'Clave1234', terminos: true,
    });
    assert.equal(r.status, 201);
    const yo = await c.get('/api/auth/yo');
    assert.equal(yo.json.usuario.email, 'ana.prueba@usp.ceu.es');
  });

  test('login con contraseña incorrecta y con correo inexistente dan el mismo error', async () => {
    const a = await cliente().post('/api/auth/login', { email: 'pablo.ruiz@usp.ceu.es', password: 'Mala1234' });
    const b = await cliente().post('/api/auth/login', { email: 'nadie@usp.ceu.es', password: 'Mala1234' });
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.equal(a.json.error, b.json.error);
  });

  test('la sesión se guarda en SQLite (sobrevive a un reinicio)', async () => {
    const c = await entrar('marta.garcia@usp.ceu.es');
    const n = db.prepare('SELECT COUNT(*) AS n FROM sesiones WHERE usuario_id = ?').get(c.usuario.id).n;
    assert.ok(n >= 1);
  });

  test('cambiar la contraseña cierra las demás sesiones', async () => {
    const pc = await entrar('javier.sanz@usp.ceu.es');
    const movil = await entrar('javier.sanz@usp.ceu.es');
    const mal = await pc.put('/api/auth/password', { actual: 'NoEsEsta1', nueva: 'NuevaClave9', nueva2: 'NuevaClave9' });
    assert.equal(mal.status, 422);
    const ok = await pc.put('/api/auth/password', { actual: 'Demo1234', nueva: 'NuevaClave9', nueva2: 'NuevaClave9' });
    assert.equal(ok.status, 200);
    assert.equal((await pc.get('/api/auth/yo')).json.usuario.id, pc.usuario.id, 'la sesión actual sigue abierta');
    assert.equal((await movil.get('/api/auth/yo')).json.usuario, null, 'la otra sesión se ha cerrado');
    await entrar('javier.sanz@usp.ceu.es', 'NuevaClave9');
  });

  test('el limitador frena la fuerza bruta en el login (429)', async () => {
    process.env.DESACTIVAR_LIMITES = '0';
    try {
      const c = cliente();
      let ultimo;
      for (let i = 0; i < 11; i++) ultimo = await c.post('/api/auth/login', { email: 'fuerza.bruta@usp.ceu.es', password: 'x' + i });
      assert.equal(ultimo.status, 429);
      assert.ok(ultimo.headers.get('retry-after'));
    } finally { process.env.DESACTIVAR_LIMITES = '1'; }
  });
});

// =====================================================================
describe('Control de acceso y seguridad', () => {
  test('un invitado no puede publicar ni pujar (401)', async () => {
    const c = cliente();
    assert.equal((await c.post('/api/productos', {})).status, 401);
    assert.equal((await c.post('/api/productos/1/pujas', { cantidad: 50 })).status, 401);
  });

  test('un usuario normal no entra en la API de administración (403) ni en /admin.html', async () => {
    const c = await entrar('pablo.ruiz@usp.ceu.es');
    assert.equal((await c.get('/api/admin/resumen')).status, 403);
    assert.equal((await c.get('/admin.html')).status, 403);
  });

  test('las páginas privadas redirigen a login a los invitados', async () => {
    const r = await cliente().get('/publicar.html');
    assert.equal(r.status, 302);
    assert.match(r.headers.get('location'), /^\/login\.html\?next=/);
  });

  test('se envían cabeceras de seguridad (CSP, nosniff, anti-iframe)', async () => {
    const r = await cliente().get('/');
    assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
  });

  test('un archivo que no es imagen se rechaza aunque diga ser image/png', async () => {
    const c = await entrar('lucia.martin@usp.ceu.es');
    const fd = new FormData();
    Object.entries({ titulo: 'Anuncio con foto falsa', descripcion: 'Esto lleva un archivo que no es una imagen de verdad.', categoria_id: '1', estado: 'usado', tipo: 'fijo', precio_salida: '5' })
      .forEach(([k, v]) => fd.append(k, v));
    fd.append('fotos', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'foto.png');
    const r = await c.post('/api/productos', undefined, { formData: fd });
    assert.equal(r.status, 400);
    assert.deepEqual(fs.readdirSync(process.env.UPLOAD_DIR), [], 'el archivo se ha borrado del disco');
  });

  test('buscar "%" no devuelve todo el catálogo (comodines LIKE escapados)', async () => {
    const r = await cliente().get('/api/productos?q=' + encodeURIComponent('%'));
    assert.equal(r.json.total, 0);
  });
});

// =====================================================================
describe('Subastas', () => {
  test('pujas: mínimo, propio anuncio, tope máximo y orden', async () => {
    const vendedor = await entrar('alejandra.vazquez@usp.ceu.es');
    const p = await publicarSubasta(vendedor);
    const pablo = await entrar('pablo.ruiz@usp.ceu.es');
    const lucia = await entrar('lucia.martin@usp.ceu.es');

    assert.equal((await vendedor.post(`/api/productos/${p.id}/pujas`, { cantidad: 20 })).status, 403);
    assert.equal((await pablo.post(`/api/productos/${p.id}/pujas`, { cantidad: 9 })).status, 409);
    assert.equal((await pablo.post(`/api/productos/${p.id}/pujas`, { cantidad: 15000 })).status, 422);
    assert.equal((await pablo.post(`/api/productos/${p.id}/pujas`, { cantidad: 10 })).status, 201);
    const baja = await lucia.post(`/api/productos/${p.id}/pujas`, { cantidad: 10.2 });
    assert.equal(baja.status, 409, 'hay que superar la puja en al menos 0,50 €');
    assert.equal((await lucia.post(`/api/productos/${p.id}/pujas`, { cantidad: 10.5 })).status, 201);
    const det = await pablo.get('/api/productos/' + p.id);
    assert.equal(det.json.precio_actual, 10.5);
    assert.equal(det.json.puja_minima, 11);
  });

  test('anti-sniping: una puja en los 2 últimos minutos alarga la subasta', async () => {
    const vendedor = await entrar('alejandra.vazquez@usp.ceu.es');
    const p = await publicarSubasta(vendedor);
    db.prepare('UPDATE productos SET termina_en = ? WHERE id = ?').run(Date.now() + 20 * 1000, p.id); // quedan 20 s
    const pablo = await entrar('pablo.ruiz@usp.ceu.es');
    const r = await pablo.post(`/api/productos/${p.id}/pujas`, { cantidad: 10 });
    assert.equal(r.json.prorrogada, true);
    assert.ok(r.json.termina_en >= Date.now() + 110 * 1000);
  });

  test('cierre automático: se adjudica al mayor postor y se le avisa', async () => {
    const vendedor = await entrar('alejandra.vazquez@usp.ceu.es');
    const p = await publicarSubasta(vendedor);
    const lucia = await entrar('lucia.martin@usp.ceu.es');
    await lucia.post(`/api/productos/${p.id}/pujas`, { cantidad: 12 });
    db.prepare('UPDATE productos SET termina_en = ? WHERE id = ?').run(Date.now() - 1, p.id);
    subastas.cerrarVencidas();
    const fila = db.prepare('SELECT situacion, comprador_id FROM productos WHERE id = ?').get(p.id);
    assert.equal(fila.situacion, 'vendido');
    assert.equal(fila.comprador_id, lucia.usuario.id);
    const aviso = db.prepare('SELECT texto FROM avisos WHERE usuario_id = ? ORDER BY id DESC LIMIT 1').get(lucia.usuario.id);
    assert.match(aviso.texto, /Has ganado/);
  });

  test('compra a precio fijo: solo una persona puede comprarlo', async () => {
    const vendedor = await entrar('alejandra.vazquez@usp.ceu.es');
    const p = await publicarSubasta(vendedor, { tipo: 'fijo', termina_en: '' });
    const [a, b] = await Promise.all([entrar('pablo.ruiz@usp.ceu.es'), entrar('lucia.martin@usp.ceu.es')]);
    const r = await Promise.all([a.post(`/api/productos/${p.id}/compra`), b.post(`/api/productos/${p.id}/compra`)]);
    assert.deepEqual(r.map((x) => x.status).sort(), [201, 409]);
  });
});

// =====================================================================
describe('Tiempo real (Socket.IO)', () => {
  test('quien sigue una subasta recibe las pujas al instante', async () => {
    const vendedor = await entrar('alejandra.vazquez@usp.ceu.es');
    const p = await publicarSubasta(vendedor);
    const invitado = await conectarSocket(null);
    invitado.emit('producto:seguir', p.id);
    await new Promise((r) => setTimeout(r, 100));
    const llega = esperarEvento(invitado, 'puja:nueva');
    const pablo = await entrar('pablo.ruiz@usp.ceu.es');
    await pablo.post(`/api/productos/${p.id}/pujas`, { cantidad: 25 });
    const ev = await llega;
    assert.equal(ev.cantidad, 25);
    assert.equal(ev.usuario, 'Pablo R.', 'solo se muestra la inicial del apellido');
    invitado.close();
  });

  test('chat: el otro participante recibe el mensaje; un tercero no puede unirse', async () => {
    const vendedor = await entrar('alejandra.vazquez@usp.ceu.es');
    const p = await publicarSubasta(vendedor);
    const comprador = await entrar('marta.garcia@usp.ceu.es');
    const conv = (await comprador.post('/api/conversaciones', { productoId: p.id })).json;

    const sv = await conectarSocket(vendedor);
    const sc = await conectarSocket(comprador);
    const unirse = (s) => new Promise((r) => s.emit('chat:unirse', conv.id, r));
    assert.equal((await unirse(sv)).ok, true);
    const llega = esperarEvento(sv, 'chat:mensaje');
    const ack = await new Promise((r) => sc.emit('chat:mensaje', { conversacionId: conv.id, texto: '¿Sigue disponible?' }, r));
    assert.equal(ack.ok, true);
    assert.equal((await llega).texto, '¿Sigue disponible?');

    const intruso = await conectarSocket(await entrar('lucia.martin@usp.ceu.es'));
    assert.equal((await unirse(intruso)).ok, false);
    [sv, sc, intruso].forEach((s) => s.close());
  });

  test('al bloquear a un usuario: se desconecta, no puede chatear y sus pujas se anulan', async () => {
    const admin = await entrar('admin@usp.ceu.es', 'Admin1234');
    const vendedor = await entrar('alejandra.vazquez@usp.ceu.es');
    const p = await publicarSubasta(vendedor);
    const carlos = await entrar('carlos.perez@usp.ceu.es');
    await carlos.post(`/api/productos/${p.id}/pujas`, { cantidad: 30 });
    const conv = (await carlos.post('/api/conversaciones', { productoId: p.id })).json;
    const s = await conectarSocket(carlos);
    const desconectado = esperarEvento(s, 'disconnect');

    const r = await admin.patch('/api/admin/usuarios/' + carlos.usuario.id, { bloqueado: true });
    assert.equal(r.status, 200);
    await desconectado;

    // Su puja ya no cuenta y el precio vuelve al de salida
    const det = await admin.get('/api/productos/' + p.id);
    assert.equal(det.json.num_pujas, 0);
    assert.equal(det.json.precio_actual, 10);
    // Su sesión REST está cerrada
    assert.equal((await carlos.get('/api/auth/yo')).json.usuario, null);
    assert.equal((await carlos.post(`/api/conversaciones/${conv.id}/mensajes`, { texto: 'hola' })).status, 401);
  });
});
