# JoaQDA en la Microsoft Store (MSIX)

Tipo de envío en Partner Center: **Aplicación MSIX o PWA** (la Store firma el paquete gratis; con EXE/MSI tendrías que firmar tú).

## Pasos
1. Cuenta de desarrollador en <https://storedeveloper.microsoft.com>.
2. *Aplicaciones y juegos > Nuevo producto > Aplicación MSIX o PWA* → reserva el nombre (p. ej. "JoaQDA"; se retiene 3 meses).
3. En *Gestión de productos > Identidad del producto* copia tres valores: `Package/Identity/Name`, `Package/Identity/Publisher` y `Package/Properties/PublisherDisplayName`.
4. Genera el paquete (PowerShell, desde `joaqda\`):
   ```powershell
   .\desktop\build-store.ps1 -IdentityName "<n>" -Publisher "<Publisher>" -PublisherDisplayName "<PublisherDisplayName>"
   ```
   El script **se niega a seguir si los valores son de ejemplo** y, en orden: crea `.venv` e instala `packaging\windows\requirements-store.txt`;
   compila `joaqda.exe` con PyInstaller; ejecuta `joaqda.exe --self-test` (módulos, datos, base de datos y migraciones, conversión de
   .txt/.docx/.pdf, Excel, bcrypt, OpenTelemetry); arranca el servidor empaquetado y pide la página principal; copia todo a `server\` junto con
   `THIRD_PARTY_NOTICES.txt` y `licenses\`; avisa de rutas largas; analiza `server\` con Defender; escribe la identidad y llama a MSBuild.
   Resultado: un `.msixupload` dentro de `dist-store\` (y `build-requirements.freeze.txt` con las versiones exactas usadas).
   Opciones: `-SkipSmokeTest`, `-SkipAntivirus`, `-SkipServer` (reutiliza `server\`).
5. Primer build: se crea `desktop\JoaQDA.Shell\packages.lock.json`; súbelo a Git para fijar las versiones de NuGet.
6. Súbelo en *Envío > Paquetes* y completa el resto de la ficha.
7. Cada versión nueva: sube el tercer número (`-Version 1.0.1.0`, `1.1.0.0`…). El cuarto siempre 0.

## Antes de enviar
- Prueba el shell sin firmar: `set JOAQDA_SERVER_EXE=<ruta>\desktop\JoaQDA.Shell\server\joaqda.exe` y `dotnet run -p:JoaQDAUnpackaged=true -p:Platform=x64`
  (desde `desktop\JoaQDA.Shell`). Crea un proyecto, importa un .txt y un .docx, selecciona texto y créale un código.
- Si puedes, instala una build firmada con certificado de prueba (Visual Studio: *Empaquetar y publicar > Crear paquetes de aplicación > Sideloading*)
  y pasa el **Windows App Certification Kit** (*Validar aplicación de la Tienda*).

## Notas para la certificación (pégalas tal cual)
**Español.** JoaQDA es una aplicación de análisis cualitativo de textos. Declara `runFullTrust` porque la ventana (WinUI 3 + WebView2) inicia como
proceso hijo el servidor empaquetado `server\joaqda.exe` (Python con PyInstaller), que escucha únicamente en `127.0.0.1`, en un puerto aleatorio
y con una clave temporal, para mostrar la interfaz. No requiere cuenta ni inicio de sesión. Los datos se guardan en `Documentos\JoaQDA`. No hay
telemetría ni publicidad. La aplicación solo accede a internet cuando el usuario lo pide: la función "importar página web" descarga la URL que
escriba, y los enlaces externos se abren en el navegador del sistema. Cómo probarla: abrir la app → crear un proyecto → importar un archivo .txt o
.docx → seleccionar un fragmento → crear un código y aplicarlo. Requiere el runtime de WebView2 (incluido en Windows 11 y en la mayoría de equipos con
Windows 10; si falta, la app lo indica con un enlace).

**English.** JoaQDA is a qualitative text analysis app. It declares `runFullTrust` because the window (WinUI 3 + WebView2) starts the bundled
`server\joaqda.exe` (Python, built with PyInstaller) as a child process; it listens only on `127.0.0.1`, on a random port and with a temporary
key, to render the UI. No account or sign-in is needed. Data is stored in `Documents\JoaQDA`. There is no telemetry or advertising. The app only
goes online when the user asks: the "import web page" feature downloads the URL the user types, and external links open in the system browser.
How to test: open the app → create a project → import a .txt or .docx file → select a passage → create a code and apply it. It needs the
WebView2 runtime (included in Windows 11 and most Windows 10 PCs; if missing, the app shows a download link).

## Política de privacidad (URL obligatoria en la práctica)
`desktop/store-listing/privacy-policy.html` es una página bilingüe lista para publicar (ya lleva el nombre y el correo del editor).
Publícala en una dirección pública tuya y pega esa URL en *Propiedades*. Describe lo que la app hace de verdad
(datos locales, sin telemetría, conexión solo a petición del usuario); si cambias algo en el código, actualízala.

## Ficha: qué evitar
- No uses "Taguette" para promocionar la app (marcas/avales). La licencia BSD de Taguette obliga a conservar el aviso de copyright:
  el script copia `LICENSE.txt`, `NOTICE.md`, `THIRD_PARTY_NOTICES.txt` y `licenses\` dentro del paquete.
- **El OCR ya viaja dentro del paquete** (Tesseract + DLL + idiomas spa/eng/osd en `server\ocr\tesseract`, sin Poppler: los PDF se leen con pdfium).
  Se puede anunciar: el usuario no instala nada. `joaqda.exe --self-test` comprueba que Tesseract arranca y reconoce un texto de prueba.
- El menú "Guía de usuario" abre la web de Taguette en el navegador; está declarado en las notas y en la política.

## Qué puede fallar
- MSBuild sin los destinos de empaquetado → añade la carga "Universal Windows Platform development" en el Instalador de Visual Studio.
- `--self-test` marca FALLA → el nombre indica qué módulo o dato falta; añádelo a `hiddenimports`/`datas` en `packaging/windows/joaqda.spec`.
- Defender marca un archivo → no subas el paquete; revisa el historial de protección y repite el build en limpio (`.venv`, `build\`, `dist\` nuevos).
- Partner Center rechaza un paquete sin firmar → vuelve a ejecutar MSBuild quitando `/p:AppxPackageSigningEnabled=false` (genera una clave temporal) o usa
  *Empaquetar y publicar > Crear paquetes de aplicación > Microsoft Store* en Visual Studio, que además asocia la identidad por ti.
- Certificación: hasta 3 días hábiles por envío.

## Pruebas en Brave (sin .exe, sin Smart App Control)
`desktop\run-brave.bat` (doble clic) arranca el servidor Python y abre Brave en modo aplicación. `run-brave.bat -Preview` muestra la barra de título integrada; `-Tab` abre una pestaña normal.
