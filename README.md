# PujaCampus

**La plataforma universitaria de subastas y compraventa de segunda mano en tiempo real.**
Proyecto final de **Sistemas Web I**, Universidad CEU San Pablo.

## Nombres del grupo

- Enzo Huin Vega
- Alejandro Gómez Ares
- Alejandra Vázquez Corbella
- Jorge González Fernández
- Alexander Neal Yague

## Descripción

PujaCampus es una aplicación web en la que los estudiantes de la universidad compran y venden material académico (libros, calculadoras, apuntes, material de laboratorio o electrónica) mediante **subastas en directo** o **venta a precio fijo**.

- **Tres roles**: invitado (ve, busca y sigue las subastas), usuario registrado (publica, puja, compra, chatea, guarda favoritos, valora y denuncia) y administrador (modera denuncias, anuncios, usuarios y categorías).
- **Registro e inicio de sesión** solo con correo universitario (`@usp.ceu.es` o `@ceu.es`).
- **Tiempo real con Socket.IO**: las pujas aparecen al instante a todos los que ven una subasta, que se adjudica sola al mayor postor cuando termina. También hay chat entre comprador y vendedor y avisos instantáneos (por ejemplo, cuando alguien supera tu puja).
- **Base de datos SQLite** con usuarios, productos, fotos, pujas, conversaciones, mensajes, valoraciones, favoritos, denuncias y avisos.
- Formularios **validados en el cliente y en el servidor**, control centralizado de errores, diseño **responsive** y accesible.
- **Anti-sniping**: una puja en los 2 últimos minutos alarga la subasta 2 minutos, para que nadie gane pujando en el último segundo.
- **Seguridad**: sesiones guardadas en SQLite, límite de intentos de login, cabeceras CSP, comprobación del contenido real de las fotos y cambio de contraseña.
- **Tests automáticos** de la API y del tiempo real (`npm test`), ejecutados en GitHub Actions en cada push.

## Estructura del repositorio

```
docs/                          Documentación
  01_PujaCampus_Documento_Inicial.pdf   Requisitos, casos de uso y justificación
  02_PujaCampus_Documento_Diseno.pdf    Sitemap, wireframes y arquitectura
  03_PujaCampus_Manual_de_Uso.pdf       Manual con capturas
  04_PujaCampus_Presentacion.pdf        Presentación
  diseno/                               Sitemap y wireframes en PNG
src/                           Aplicación (Node.js)
  server.js                    Arranque: Express, sesiones, rutas, Socket.IO
  db/                          Esquema SQLite y datos de demostración
  lib/                         Validación, errores, lógica de subastas, tiempo real
  middleware/                  Control de acceso por rol
  routes/                      API REST
  realtime/                    Eventos de Socket.IO
  public/                      Front-end (HTML, CSS y JS propios)
  test/                        Tests automáticos (node:test + socket.io-client)
.github/workflows/tests.yml    Ejecuta los tests en cada push
Dockerfile, docker-compose.yml
MEJORAS.md                     Cambios de la versión 1.1
```

## Requisitos

- **Node.js 20 o superior** (recomendado Node.js 22 LTS) y npm.
- No hace falta instalar ninguna base de datos: SQLite se crea sola en `src/data/pujacampus.db`.
- `better-sqlite3` trae binarios precompilados para Windows, macOS (Intel y Apple Silicon) y Linux. Si en algún equipo no los encuentra, necesita las herramientas de compilación (Xcode Command Line Tools en Mac o "Desktop development with C++" en Windows).

## Ejecución en local

```bash
cd src
npm install
npm start
```

Abre **http://localhost:3000**.

La primera vez se cargan automáticamente datos de demostración. Para dejar la base de datos como al principio (las subastas vuelven a terminar dentro de 8 min, 45 min, 2 h, etc.):

```bash
npm run reset
```

> Antes de la demo conviene ejecutar `npm run reset`, porque los plazos de las subastas de ejemplo se calculan a partir del momento en que se cargan.

### Cuentas de demostración

| Rol | Correo | Contraseña |
|---|---|---|
| Usuario | alejandra.vazquez@usp.ceu.es | Demo1234 |
| Usuario | pablo.ruiz@usp.ceu.es | Demo1234 |
| Usuario | lucia.martin@usp.ceu.es | Demo1234 |
| Usuario | marta.garcia@usp.ceu.es · javier.sanz@usp.ceu.es | Demo1234 |
| Administrador | admin@usp.ceu.es | Admin1234 |

Para ver el tiempo real, abre la misma subasta en dos navegadores (o en una ventana normal y otra de incógnito) con usuarios distintos y puja desde uno de ellos.

### Tests

```bash
cd src
npm test
```

Arrancan el servidor en un puerto libre con una base de datos temporal (no tocan tus datos) y comprueban, entre otras cosas, el registro y el login, los permisos por rol, las pujas, la prórroga anti-sniping, el cierre automático de subastas, el chat y las pujas en directo por Socket.IO y el bloqueo de usuarios. Tardan unos 5 segundos.

### Variables de entorno (opcionales)

| Variable | Por defecto | Para qué sirve |
|---|---|---|
| `PORT` | `3000` | Puerto del servidor |
| `SESSION_SECRET` | se genera solo | Secreto de la cookie de sesión. Si no se define, se crea uno aleatorio y se guarda en `DATA_DIR/.session-secret` |
| `DATA_DIR` | `src/data` | Carpeta de la base de datos |
| `UPLOAD_DIR` | `src/uploads` | Carpeta de las fotos subidas |
| `NODE_ENV` | — | Con `production`, la cookie se marca como segura si se usa HTTPS |
| `PRORROGA_MS` | `120000` | Cuánto se alarga una subasta si se puja en sus últimos minutos (anti-sniping) |

## Despliegue

### Con Docker

```bash
docker compose up --build
```

La aplicación queda en http://localhost:3000. La base de datos, las sesiones y las fotos se guardan en el volumen `pujacampus-datos`. El contenedor se ejecuta sin privilegios de root y Docker comprueba su estado en `/salud`.

### En la nube (Render, Railway o similar)

1. Crear un servicio web a partir de este repositorio usando el `Dockerfile` (o, sin Docker, con *root directory* `src`, *build command* `npm install` y *start command* `npm start`).
2. Definir `NODE_ENV=production` y, opcionalmente, `SESSION_SECRET` (si no, se genera uno y se guarda en el disco persistente).
3. Montar un disco persistente en `/app/data` (con Docker) para no perder la base de datos al reiniciar.
4. El servicio tiene que admitir WebSockets (Render y Railway los admiten) para que funcione Socket.IO.

## Tecnologías

HTML5, CSS3 y JavaScript propios (sin frameworks) · Node.js · Express · express-session · bcryptjs · SQLite (better-sqlite3) · Socket.IO · multer · Docker · node:test · GitHub Actions.
