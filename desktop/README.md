# JoaQDA Shell (WinUI 3 + WebView2)

Ventana de escritorio sin barra de título nativa. La barra (arrastre, minimizar, maximizar, cerrar) la dibuja la
página: `static/css/joaqda-shell.css`, `static/js/joaqda-shell.js` y el bloque `#jq-appbar` de `base.html`.
Solo aparece cuando existe `window.chrome.webview`; en un navegador normal no se ve
(para ver cómo queda: abre cualquier página con `?jqshell=preview`).

**Estado:** el C# del host compila en Windows (.NET 8). El empaquetado MSIX (`Package.appxmanifest`, `Assets/`, `build-store.ps1`) está
escrito pero **no se ha ejecutado de punta a punta**: `build-store.ps1` ahora comprueba por sí mismo el ejecutable (`joaqda.exe --self-test`,
arranque del servidor y análisis con Defender), pero el primer build real hay que hacerlo en Windows. La parte web sí se probó en Chromium.

- **Publicar en la Microsoft Store:** ver [`STORE_SUBMISSION.md`](STORE_SUBMISSION.md) y `build-store.ps1`.
- **Probar sin el .exe (Brave):** `desktop\run-brave.bat` (doble clic; llama a `desktop\run-brave.ps1`). Smart App Control bloquea el `.exe`
  sin firmar, pero no bloquea Python ni el navegador.
- El proyecto se empaqueta como MSIX por defecto. El modo antiguo sin empaquetar: `dotnet build -p:JoaQDAUnpackaged=true`.

## Compilar y probar

1. Instala el SDK de .NET 8 y las cargas de trabajo de Windows App SDK.
2. `Microsoft.WindowsAppSDK` (`1.8.*`) y `Microsoft.Windows.SDK.BuildTools` (`10.*`) son versiones flotantes. El `.csproj` activa `RestorePackagesWithLockFile`: el primer restore crea `packages.lock.json` con las versiones exactas; súbelo a Git y los siguientes builds usarán esas mismas.
3. Desarrollo: `set JOAQDA_REPO=C:\ruta\a\joaqda` y `dotnet run -c Debug -p:Platform=x64`
   (lanza `python -u -m joaqda.main --no-browser --bind 127.0.0.1 --port <libre>`).
4. Producción: copia la salida de PyInstaller (`packaging/windows`, `dist/joaqda/`) a `server\` junto al exe; el host busca `server\joaqda.exe`.

## Protocolo página ⇄ host
- página → host: `{type:"jq:ready"}`, `{type:"jq:window", action:"minimize|maximize|restore|close"}`
- host → página: `{type:"jq:state", maximized:bool, active:bool}` (con `PostWebMessageAsJson`)
- El host ignora mensajes que no vengan de `http://127.0.0.1:<puerto del servidor>`.

## Cómo evita los errores de tu lista
| Error | Dónde se evita |
|---|---|
| Usar `CoreWebView2` antes de `EnsureCoreWebView2Async` | `StartAsync`: `await Web.EnsureCoreWebView2Async()` y recién entonces se toca `CoreWebView2` y se llama a `Navigate`; `PostState` devuelve si `CoreWebView2` es `null` |
| `.Result` / `.Wait()` | No hay ninguno: el arranque del servidor y la espera del puerto son `async` de punta a punta |
| Dar por hecho que el runtime existe | `GetAvailableBrowserVersionString()` al iniciar, con mensaje y enlace de descarga si falta; además se compara con 123.0.2420.47 (`IsOlderThan`; `CompareBrowserVersions` no existe en WinUI 3) |
| Control en hilo secundario | `MainWindow` se crea en `App.OnLaunched` (hilo de la interfaz); los eventos del proceso (hilos del pool) solo completan un `TaskCompletionSource` |
| Texto del usuario en `ExecuteScriptAsync` | No se usa `ExecuteScriptAsync`; los datos van con `PostWebMessageAsJson` y objetos de valores fijos |
| WebView2 para OAuth | No hay login externo; la navegación fuera de `127.0.0.1:<puerto>` se cancela y se abre en el navegador del sistema (solo http/https) |
| Mezclar patrones de frameworks | Todo es WinUI 3 (empaquetado como MSIX por defecto); no hay `Dispatcher` de WPF ni `Invoke` de WinForms |
| Hilo de la interfaz | Tras cada `await` del arranque se sigue en el hilo de XAML; si algún día se actualiza la interfaz desde otro hilo, usar `DispatcherQueue.TryEnqueue` |

## Lista de comprobación del primer arranque en Windows
- [ ] Compila sin errores (versiones de paquetes fijadas).
- [ ] La ventana no tiene barra nativa y se puede redimensionar por los bordes.
- [ ] Arrastrar la barra de la página mueve la ventana; doble clic maximiza/restaura (viene de `app-region: drag`; exige WebView2 ≥ 1.0.2420.47).
- [ ] Los tres botones funcionan y el icono de maximizar cambia a restaurar al maximizar (también con Win+↑).
- [ ] Al cerrar la ventana no queda `joaqda.exe` ejecutándose.
- [ ] Un enlace externo (Guía de usuario) se abre en el navegador, no dentro de la ventana.
- [ ] Sin runtime de WebView2 aparece el aviso con el enlace de descarga.
- [ ] Con los diálogos de Bootstrap abiertos la barra sigue visible y usable.
No esperaría snap layouts al pasar el cursor por Maximizar: eso lo da el botón nativo, no uno dibujado en la página.
