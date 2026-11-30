# PujaCampus 1.1 · Mejoras

Resumen de los cambios respecto a la versión entregada (1.0). La interfaz y la API son las mismas: todo lo que funcionaba sigue funcionando igual.

## Fallos corregidos

| Problema | Qué pasaba | Solución |
|---|---|---|
| Usuario bloqueado con la página abierta | El bloqueo solo le enviaba un aviso: su socket seguía conectado y podía **seguir enviando mensajes de chat**. Sus pujas seguían contando y podía **ganar subastas**. | Al bloquear se cierran todas sus sesiones, se desconectan sus sockets, se anulan sus pujas en subastas activas (recalculando el precio) y el cierre automático ignora a usuarios bloqueados. |
| Redirección abierta en el login | `login.html?next=/\otra-web.com` llevaba a otro dominio tras iniciar sesión (el navegador trata `/\` como `//`). Útil para phishing. | Solo se aceptan rutas internas que empiecen por una única `/`. |
| Sesiones en memoria | Con el `MemoryStore` por defecto, **cada reinicio cerraba la sesión de todo el mundo**, la memoria crecía sin límite (express-session lo desaconseja en producción) y no se podían cerrar las sesiones de un usuario. | Almacén de sesiones propio en SQLite (`lib/sesiones.js`), con limpieza periódica de las caducadas. |
| Búsqueda con `%` o `_` | Buscar `%` devolvía todo el catálogo: son comodines de `LIKE`. | Se escapan antes de buscar (catálogo y panel de administración). |
| Anuncio retirado con pujas | Quien había pujado no se enteraba de que la subasta había desaparecido. | Se avisa a todos los pujadores y la página del producto abierta redirige al catálogo. |
| Fotos antiguas | Al cambiar las fotos de un anuncio, las anteriores se quedaban en el disco para siempre. | Se borran al sustituirlas. |
| Iconos de categorías nuevas | Con la CSP, el `onerror` en línea del inicio quedaba bloqueado: una categoría creada desde el panel (p. ej. «Deportes») salía con la imagen rota, también en sus anuncios. | El icono por defecto se elige en el servidor si no existe el SVG, y en el cliente con `addEventListener('error')`. |
| Privacidad | Algunos avisos mostraban el nombre y apellido completos, aunque el resto de la web solo muestra la inicial del apellido. | Se usa siempre `nombreCorto()` (que además estaba duplicado en 4 archivos y ahora está en uno solo). |

## Seguridad

- **Límite de intentos** (`lib/limitador.js`, sin dependencias): login (10 cada 15 min por IP y correo), registro, contacto, pujas, publicar y chat. Responde `429` con `Retry-After`.
- **Login sin pistas por tiempo de respuesta**: antes, un correo inexistente respondía más rápido que uno existente (no se ejecutaba bcrypt) y así se podía averiguar quién está registrado.
- **Cabeceras de seguridad** (`lib/seguridad.js`): Content-Security-Policy (solo JS del propio dominio), `nosniff`, anti-iframe (clickjacking), `Referrer-Policy`.
- **Fotos verificadas por contenido**: el tipo que declara el navegador se puede falsear. Ahora se comprueban los primeros bytes del archivo (JPEG, PNG, GIF, WEBP).
- **Secreto de sesión**: si no se define `SESSION_SECRET` (o se deja el de ejemplo), se genera uno aleatorio y se guarda en la carpeta de datos, en lugar de usar un valor fijo conocido por cualquiera que lea el repositorio.
- **Tope de puja** de 10.000 € para evitar errores de tecleo (15000 en vez de 15,00).
- Docker: el contenedor ya no se ejecuta como root y tiene *healthcheck* en `/salud`.

## Funcionalidades nuevas

- **Anti-sniping**: una puja en los 2 últimos minutos alarga la subasta hasta 2 minutos desde ese momento. La cuenta atrás se actualiza en directo en todos los navegadores y se muestra un aviso. Explicado en las preguntas frecuentes y en los términos.
- **Cambiar contraseña** desde *Mi perfil*, con validación en cliente y servidor. Cierra la sesión en los demás dispositivos.

## Calidad

- **19 tests automáticos** (`cd src && npm test`) con `node:test`, incluido en Node.js. Prueban la API REST y Socket.IO contra el servidor real con una BD temporal.
- **GitHub Actions** ejecuta los tests en Node 20 y 22 en cada push y pull request.
- Los CSS, JS e imágenes se sirven antes de cargar la sesión: no se consulta la BD para cada recurso estático.

## Archivos nuevos

`src/lib/sesiones.js` · `src/lib/limitador.js` · `src/lib/seguridad.js` · `src/test/pujacampus.test.js` · `.github/workflows/tests.yml` · `MEJORAS.md`

## Pendiente de actualizar en la documentación (PDF)

Ya actualizado en los PDF de `docs/` (versión 2.1): 13 tablas, módulos nuevos de `lib/`, RNF6–RNF7, cambio de contraseña y prórroga anti-sniping.
