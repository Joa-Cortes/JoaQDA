# Auditoría de código JoaQDA (v8)

Alcance: revisión estática de todo el proyecto (no se pudo ejecutar el servidor ni sus tests: sin `tornado` ni red).
Comprobado tras los cambios: `py_compile` en todo el Python, `node --check` en todo el JS, `ruff` (F, E9, B904, B006) sin avisos.

## Corregido
- **XSS en atributos** (`joaqda-ux.js`): `esc()` usaba el `escapeHtml` global, que no escapa comillas; con nombres con `"` se rompía `title="..."` y `placeholder="..."`. Ahora escapa `& < > " '`.
- **SSRF con IPv4 mapeada** (`web/features.py`, `_is_public_address`): `::ffff:127.0.0.1` y similares podían saltarse el filtro de direcciones privadas. Ahora se desenvuelve la IPv4 antes de comprobar.
- **B904** (31 sitios en `convert.py`, `database/copy.py`, `import_codebook.py`, `web/api.py`, `web/base.py`, `web/features.py`): `raise` dentro de `except` ahora lleva `from None`; mismo comportamiento, trazas más limpias.
- **B006** (`web/views.py`): argumento por defecto mutable `errors=[]` sustituido por `None`.

## Comprobado y correcto
- HTML importado: `bleach.clean` con lista blanca estricta (sin `on*`, sin `script`/`iframe`/`svg`, protocolos por defecto; `img` solo `src`). Cubre subidas, Web Collector y el HTML enviado por los importadores del cliente.
- `MediaServe`: `X-Content-Type-Options: nosniff` y `CSP: sandbox`; las ranges se acotan.
- `WebFetch`: solo http/https, puertos limitados, redirecciones revisadas una a una, 5 MB máximo.
- `ProjectMerge`: archivo en directorio temporal que se borra siempre; errores devuelven 400 genérico.

## Pendiente: requiere tu decisión (no lo cambié por riesgo)
1. **Media. DNS rebinding en `WebFetch`.** Se resuelve el nombre para validar y el cliente HTTP lo vuelve a resolver al conectar. Arreglo: pasar a `AsyncHTTPClient` un `resolver` que valide cada IP al conectar. Necesita probarse con `tornado` instalado.
2. **Media. `ProjectMerge`/`SaveAs` abren un .sqlite3 subido por el usuario** de forma síncrona dentro de una petición async: puede bloquear el servidor con archivos grandes. Arreglo: limitar tamaño y mover el trabajo a un hilo (`run_in_executor`).
3. **Baja. `img src` externo en documentos importados**: permite que un documento cargue imágenes remotas al abrirse (privacidad). Arreglo: quitar `img` remotas o proxyarlas.
4. **Baja. `assert` en `web/base.py`** (líneas 92-286) usados como comprobación interna: con `python -O` desaparecen. Revisar caso a caso si alguno valida datos de la petición.
5. **Baja. `main.py` ejecuta el archivo de configuración con `exec`** (diseño original de Taguette): asegurar que el archivo solo lo puede escribir el administrador.
6. **No verificado a fondo:** ~54 usos de `innerHTML` en el JS; el filtro automático no encontró huecos evidentes en `joaqda-*.js`, pero no se revisó cada concatenación una a una. Tampoco se revisaron en detalle rendimiento con miles de resaltados ni condiciones de carrera en `Extras` (PUT del JSON completo del proyecto).

## Aplicado en v8 (primera opción de cada propuesta)
1. **DNS rebinding**: `WebFetch` usa un resolvedor propio (`_PublicOnlyResolver`) que rechaza IPs no públicas en el momento de conectar, y cierra el cliente al terminar. *Sin probar con tornado instalado.*
2. **Archivos de proyecto**: `ProjectMerge` rechaza con 413 los archivos mayores que `MAX_PROJECT_FILE_MB` (por defecto 500). Como tornado rechaza cuerpos de más de 100 MB, `main.py` sube `max_body_size`/`max_buffer_size` del servidor a ese valor; ojo: aplica a todas las subidas y cada una se mantiene en memoria mientras se lee. Si usas nginx/Apache como proxy, sube también `client_max_body_size` (en `contrib/nginx.conf` está en 2M) o `LimitRequestBody` (en `contrib/apache2.conf`).
3. **Imágenes remotas**: CSP `img-src 'self' data:` en todas las páginas. Para permitirlas: `ALLOW_REMOTE_IMAGES = True` en el archivo de configuración. Los medios del proyecto se sirven desde el propio sitio y no se ven afectados.
4. **`assert` de `web/base.py`**: revisados los 6. Todos son invariantes internas (formato de la pseudo-localización, contadores de `ngettext`, `project_id` ya convertido a `int` por el llamador); ninguno valida datos de la petición. No se cambian.
5. **`exec` de la configuración**: se mantiene; el servidor avisa en el log si el archivo es escribible por otros usuarios.
6. **innerHTML**: la opción `html:` de `h()` se renombra `unsafeHtml:` (un único uso, constante). Nuevo `tests/js/test_escape.js`: pasa cargas hostiles por todos los importadores y falla si queda HTML sin escapar (verificado rompiendo el escapado a propósito). `esc()` de `joaqda-parsers.js` también escapa `'`.

Para ejecutar los tests JS: `node tests/js/test_parsers.js && node tests/js/test_escape.js`.
Antes de desplegar: instalar `tornado` y probar el Web Collector con una URL pública y con `http://127.0.0.1`.
