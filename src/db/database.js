// Conexión a la base de datos SQLite y creación del esquema.
// Usamos better-sqlite3: es síncrono, rápido y no necesita servidor aparte.
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, 'pujacampus.db');

const db = new Database(DB_FILE);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS usuarios (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre        TEXT    NOT NULL,
  email         TEXT    NOT NULL UNIQUE,
  password_hash TEXT    NOT NULL,
  grado         TEXT,
  rol           TEXT    NOT NULL DEFAULT 'usuario' CHECK (rol IN ('usuario','admin')),
  bloqueado     INTEGER NOT NULL DEFAULT 0,
  creado_en     INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS categorias (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL UNIQUE,
  slug   TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS productos (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  vendedor_id   INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  categoria_id  INTEGER REFERENCES categorias(id) ON DELETE SET NULL,
  titulo        TEXT    NOT NULL,
  descripcion   TEXT    NOT NULL,
  estado        TEXT    NOT NULL CHECK (estado IN ('nuevo','como-nuevo','buen-estado','usado')),
  tipo          TEXT    NOT NULL CHECK (tipo IN ('subasta','fijo')),
  precio_salida REAL    NOT NULL,
  precio_actual REAL    NOT NULL,
  termina_en    INTEGER,
  situacion     TEXT    NOT NULL DEFAULT 'activo' CHECK (situacion IN ('activo','vendido','finalizado','eliminado')),
  comprador_id  INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en     INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS imagenes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  producto_id INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  ruta        TEXT    NOT NULL,
  orden       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS pujas (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  producto_id INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  cantidad    REAL    NOT NULL,
  avisar      INTEGER NOT NULL DEFAULT 0,
  creado_en   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS favoritos (
  usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  producto_id INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  creado_en   INTEGER NOT NULL,
  PRIMARY KEY (usuario_id, producto_id)
);

CREATE TABLE IF NOT EXISTS denuncias (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  producto_id  INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  denunciante_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  motivo       TEXT    NOT NULL,
  situacion    TEXT    NOT NULL DEFAULT 'pendiente' CHECK (situacion IN ('pendiente','resuelta','descartada')),
  creado_en    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS conversaciones (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  producto_id  INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  comprador_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  vendedor_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  creado_en    INTEGER NOT NULL,
  UNIQUE (producto_id, comprador_id)
);

CREATE TABLE IF NOT EXISTS mensajes (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  conversacion_id INTEGER NOT NULL REFERENCES conversaciones(id) ON DELETE CASCADE,
  emisor_id       INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  texto           TEXT    NOT NULL,
  leido           INTEGER NOT NULL DEFAULT 0,
  creado_en       INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS valoraciones (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  autor_id    INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  valorado_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  producto_id INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  estrellas   INTEGER NOT NULL CHECK (estrellas BETWEEN 1 AND 5),
  comentario  TEXT,
  creado_en   INTEGER NOT NULL,
  UNIQUE (autor_id, producto_id)
);

CREATE TABLE IF NOT EXISTS avisos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  texto      TEXT    NOT NULL,
  enlace     TEXT,
  leido      INTEGER NOT NULL DEFAULT 0,
  creado_en  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS contactos (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre    TEXT NOT NULL,
  email     TEXT NOT NULL,
  mensaje   TEXT NOT NULL,
  creado_en INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_productos_situacion ON productos(situacion, tipo, termina_en);
CREATE INDEX IF NOT EXISTS idx_pujas_producto ON pujas(producto_id, cantidad DESC);
CREATE INDEX IF NOT EXISTS idx_mensajes_conv ON mensajes(conversacion_id, creado_en);
`);

module.exports = db;
module.exports.DB_FILE = DB_FILE;
