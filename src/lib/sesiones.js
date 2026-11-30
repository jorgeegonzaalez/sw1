// Almacén de sesiones en SQLite para express-session.
// El MemoryStore por defecto pierde todas las sesiones al reiniciar el servidor,
// no libera memoria (express-session avisa de ello en producción) y no permite
// cerrar las sesiones de un usuario concreto. Guardándolas en la misma BD:
//  - sobreviven a reinicios y despliegues,
//  - se pueden borrar todas las de un usuario (al bloquearlo o cambiar la contraseña).
const session = require('express-session');
const db = require('../db/database');

db.exec(`
CREATE TABLE IF NOT EXISTS sesiones (
  sid        TEXT    PRIMARY KEY,
  usuario_id INTEGER,
  datos      TEXT    NOT NULL,
  expira     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sesiones_usuario ON sesiones(usuario_id);
CREATE INDEX IF NOT EXISTS idx_sesiones_expira ON sesiones(expira);
`);

const UN_DIA = 24 * 3600 * 1000;

class AlmacenSQLite extends session.Store {
  constructor({ limpiarCadaMs = 15 * 60 * 1000 } = {}) {
    super();
    this.q = {
      get: db.prepare('SELECT datos, expira FROM sesiones WHERE sid = ?'),
      set: db.prepare(`INSERT INTO sesiones (sid, usuario_id, datos, expira) VALUES (@sid, @usuario_id, @datos, @expira)
        ON CONFLICT(sid) DO UPDATE SET usuario_id = excluded.usuario_id, datos = excluded.datos, expira = excluded.expira`),
      touch: db.prepare('UPDATE sesiones SET expira = ? WHERE sid = ?'),
      destroy: db.prepare('DELETE FROM sesiones WHERE sid = ?'),
      limpiar: db.prepare('DELETE FROM sesiones WHERE expira <= ?'),
    };
    this.temporizador = setInterval(() => this.limpiar(), limpiarCadaMs);
    this.temporizador.unref();
  }

  static expira(sess) {
    const e = sess && sess.cookie && sess.cookie.expires;
    return e ? new Date(e).getTime() : Date.now() + UN_DIA;
  }

  get(sid, cb) {
    try {
      const fila = this.q.get.get(sid);
      if (!fila) return cb(null, null);
      if (fila.expira <= Date.now()) { this.q.destroy.run(sid); return cb(null, null); }
      cb(null, JSON.parse(fila.datos));
    } catch (err) { cb(err); }
  }

  set(sid, sess, cb = () => {}) {
    try {
      this.q.set.run({ sid, usuario_id: sess.usuarioId || null, datos: JSON.stringify(sess), expira: AlmacenSQLite.expira(sess) });
      cb(null);
    } catch (err) { cb(err); }
  }

  touch(sid, sess, cb = () => {}) {
    try { this.q.touch.run(AlmacenSQLite.expira(sess), sid); cb(null); } catch (err) { cb(err); }
  }

  destroy(sid, cb = () => {}) {
    try { this.q.destroy.run(sid); cb(null); } catch (err) { cb(err); }
  }

  limpiar() { this.q.limpiar.run(Date.now()); }
}

// Cierra todas las sesiones de un usuario (excepto, opcionalmente, la actual)
function cerrarSesionesDe(usuarioId, salvoSid = null) {
  db.prepare('DELETE FROM sesiones WHERE usuario_id = ? AND sid IS NOT ?').run(usuarioId, salvoSid);
}

module.exports = { AlmacenSQLite, cerrarSesionesDe };
