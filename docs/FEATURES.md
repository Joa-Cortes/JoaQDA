# Funciones de la cinta de JoaQDA

Pestañas **Inicio, Importar, Códigos y Memos** (más la pestaña Proyecto que ya existía).
Interfaz en español e inglés (según el idioma del navegador/servidor).

## Inicio
| Botón | Qué hace |
|---|---|
| Nuevo proyecto / Abrir proyecto | Crear proyecto; lista de proyectos o abrir archivo `.sqlite3` |
| Datos / Códigos / Memos / Visor de documento | Muestran u ocultan cada panel |
| Segmentos recuperados | Segmentos de los **códigos activados** dentro de los **documentos activados** (casillas en las listas); combinación O/Y desde la barra de estado |
| Diseños de ventana | Presets de paneles |
| Diario | Entradas con fecha, autor, título y texto (se guardan en el proyecto) |
| Trabajo en equipo | Colaboradores (modo multiusuario), exportar/importar proyecto, fusionar |
| Fusionar proyectos | Añade documentos, segmentos y memos de otro `.sqlite3`; unifica códigos con la misma ruta |
| Guardar proyecto como | Copia completa con otro nombre |
| Guardar y anonimizar | Descarga `.sqlite3` sin autores, historial, nombres de archivo ni rutas externas |
| Proyecto desde documentos activados | Proyecto nuevo solo con esos documentos (y todos los códigos) |
| Archivos externos | Registro de archivos grandes por ruta/URL (no se importan) |
| Archivar datos | `.zip` con HTML, CSV, Markdown y copia reimportable |

## Importar
Textos/PDF/Tablas (flujo original) · Transcripciones (texto, `#00:01:23#`, `[00:01:23]`, `.srt`, `.vtt`) ·
Grupos focales · Imágenes, Audios, Videos (el archivo se guarda y se muestra sobre el documento;
las marcas `[hh:mm:ss]` saltan al momento) · Datos de encuesta (por encuestado o por pregunta) ·
Twitter y YouTube (desde exportaciones JSON/JSONL/CSV; no se conecta a las redes) ·
Web Collector (descarga páginas por URL) · Texto estructurado (divide por `#`, MAYÚSCULAS o regex) ·
Tabla Excel (hoja completa o fila = documento) · Bibliográficos (RIS, BibTeX, CSV de Zotero) ·
Crear documento · Convertir texto (dividir por encabezados/párrafos, copia normalizada).

## Códigos
Nuevo código · Codificación creativa (arrastrar para anidar, Alt+soltar fusiona) · Codificación
inteligente (párrafo a párrafo, teclas 1–9) · Estadística de subcódigos (con CSV) · Favoritos (★) ·
Accesos directos (Alt + tecla) · Tabla de alias · Importar/Exportar sistema de códigos ·
Importar códigos y memos desde Excel/CSV · Nube de códigos.

## Memos
Nuevo memo libre · filtros por tipo (libres, de códigos, en-documento, en-multimedia, de documentos,
de conjuntos de documentos y de códigos) · Todos · Vista general (ordenable) · Memo del proyecto ·
Buscar en memos. Cada memo abierto tiene un botón **Cerrar** abajo a la izquierda (y Esc).

## Barra del visor
Selector de documento · código in vivo · códigos activados · favoritos · seleccionar párrafo ·
5 colores de resaltado · emoticódigos · codificación inteligente · repetir último código ·
quitar codificaciones · memo sobre la selección. Barra de estado con documentos/códigos activados.

## Margen de códigos del visor
Junto a la hoja del documento hay una columna de **notas al margen: una por fragmento**, con todos sus códigos en lista (nombre en negrita y, al lado, su ruta jerárquica en pequeño; icono de memo si el código o el segmento tienen uno). El subrayado del texto se mantiene. Una **llave** en el color del primer código abarca el fragmento y un filete la une a su nota; si la nota tuvo que bajar por falta de sitio, un riel punteado la sigue hasta el fragmento. Los fragmentos que se solapan usan llaves en carriles distintos.
* **Izquierda / derecha:** botones «Códigos» al final de la barra del visor; se recuerda por proyecto.
* **Clic** en un código de la nota: resalta el segmento y atenúa el resto (Esc o clic otra vez para quitar). Pasar el cursor por la nota o por el texto ilumina al otro.
* **Clic derecho, ⋯ o tecla de menú** (↑/↓ mueven entre códigos). El menú lleva como cabecera el código pulsado y se ordena en cuatro grupos:
  1. *Ver:* resaltar el segmento · mostrar solo este código aquí (filtro) · mostrar citas del código (segmentos recuperados).
  2. *Memos:* abrir o crear el memo del segmento · abrir o crear el memo del código.
  3. *Editar:* copiar el segmento con datos de fuente (texto, documento, posición y códigos) · editar los códigos del segmento · renombrar o editar el código · cambiar su color.
  4. *Quitar:* quitar este código del segmento (Supr).
* **Arrastrar** un código sobre otro segmento (texto o nota) copia el código; con **Alt** lo mueve.
* Con el lector estrecho la columna se compacta (solo nombre).

## Codificar el texto seleccionado (sin ventanilla)
Al seleccionar texto ya no aparece ninguna ventanilla. El fragmento queda «listo» (aparece un aviso discreto en la barra del visor) y se puede codificar de cuatro maneras, combinables sobre el mismo fragmento (los códigos se suman al mismo segmento, sin duplicados):
1. **Clic derecho** sobre la selección: Asignar códigos… · Codificar in vivo · Codificación rápida (códigos activados) · Recientes · Favoritos · Crear cita libre · Memo sobre la selección · Copiar.
2. **Clic en un código** de la lista de la izquierda. **Alt+clic** = ver sus segmentos (como antes). Sin fragmento listo, el clic funciona como siempre.
3. **Arrastrar el texto seleccionado** hasta un código de la lista.
4. **Arrastrar un código** de la lista hasta el texto: sobre el fragmento seleccionado o sobre un segmento ya codificado.
Esc o un clic dentro del documento sueltan el fragmento. Clic derecho sobre un segmento ya codificado: editar códigos, memo, copiar, eliminar.

## Tamaño y zoom
* **Interfaz** (todas las páginas): base fija de 14 px (87,5 %), el tamaño habitual en Windows.
* **Texto del documento** (visor): botones **A− / 100 % / A+** en la barra del visor, o Ctrl + rueda, Ctrl + «+», Ctrl + «−» y Ctrl + 0 con el visor abierto. 70–220 %.
* **Teclas 1–9** con un fragmento listo: codifican con el código reciente n.º 1–9 (los mismos que enumera «Recientes» en el clic derecho).

## Paneles de la izquierda
Filas compactas (≈ 22 px). Ya no hay botones «Editar»: **clic derecho** en un documento (abrir, activar, memo, añadir a conjunto, editar, eliminar), un código (codificar el fragmento, ver segmentos, activar, favorito, nuevo subcódigo, editar/fusionar, color, memo, eliminar), un memo (abrir, eliminar) o un conjunto. Los menús también son más bajos.

## Notas técnicas
* Migración nueva `a7d4c1e90b3f` (tablas `project_extras` y `media_files`); se aplica sola al arrancar.
* Favoritos, alias, accesos directos, conjuntos, diario y tipos de memo se guardan en `project_extras`
  (compartidos por el proyecto). La activación de documentos/códigos es por navegador.
* Al fusionar proyectos no se fusionan los extras del proyecto importado (conjuntos, diario, tipos de memo).
* Pruebas: `node tests/js/test_parsers.js` y `python -m unittest discover -s tests -p test_project_extras.py`.

## Cinta
* Los botones van sobre fondo blanco, en orden lógico de izquierda a derecha (una línea fina separa cada grupo).
* Si la cinta no cabe, aparecen flechas a los lados (también funciona la rueda del ratón).
* Todos los botones se activan con Enter o Espacio y tienen tooltip.

## OCR (PDF escaneados e imágenes)
Al importar, JoaQDA reconoce el texto **en tu propia máquina**, sin servicios de IA ni conexión a internet,
con Tesseract + Poppler. Solo se pasan por OCR las páginas que no tienen texto; las demás se leen directamente.
Admite `.pdf` (escaneados o mixtos), `.png`, `.jpg`, `.tif`, `.bmp`. Si falta Tesseract, todo sigue como antes.
Ajustes en el archivo de configuración: `OCR_ENABLED`, `OCR_LANGS` (`spa+eng`), `OCR_DPI` (200; 150 es más rápido,
300 mejor para letra pequeña), `OCR_WORKERS` (0 = un proceso por núcleo) y `OCR_TIMEOUT`.
Instalación: `apt install tesseract-ocr tesseract-ocr-spa poppler-utils`.

### OCR en Windows / sin instalar nada del sistema
JoaQDA busca `tesseract` y `pdftoppm` en este orden: el PATH, la variable `JOAQDA_OCR_DIR`, una carpeta `ocr` junto a la
aplicación (`ocr\tesseract\tesseract.exe`, `ocr\tesseract\tessdata\spa.traineddata`, `ocr\poppler\Library\bin\pdftoppm.exe`)
y las rutas típicas (`C:\Program Files\Tesseract-OCR`). Si faltan, al importar un escaneo el programa lo dice con un mensaje
claro en lugar de fallar en silencio. Formatos de imagen: png, jpg, tif, bmp, gif, webp.
