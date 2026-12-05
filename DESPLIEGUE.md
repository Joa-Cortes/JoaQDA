# JoaQDA en la web

**GitHub Pages solo sirve archivos estáticos** (HTML/CSS/JS). JoaQDA necesita un servidor Python (Tornado, base de datos, OCR), así que no puede correr dentro de Pages. Por eso este paquete trae dos partes:

| Parte | Dónde vive | Qué es |
|---|---|---|
| `site/` | GitHub Pages | Página de presentación con botón «Abrir la aplicación» |
| `Dockerfile` + `docker/config.py` + `render.yaml` | Render (o cualquier hosting con Docker) | La aplicación real, con OCR (Tesseract español/inglés) |

## 1. Subir todo a GitHub
La web de GitHub solo deja arrastrar 100 archivos por vez y este proyecto tiene más de 300, así que usa Git:

```bash
unzip joaqda-web.zip && cd joaqda-web
git init -b main
git add .
git commit -m "JoaQDA web"
git remote add origin https://github.com/TU_USUARIO/joaqda.git   # crea antes el repo vacío en github.com/new
git push -u origin main
```
(O usa GitHub Desktop: «Add local repository» → Publish.)

## 2. Activar la página (GitHub Pages)
En el repositorio: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
El workflow `.github/workflows/pages.yml` publica `site/` en `https://TU_USUARIO.github.io/joaqda/`.

## 3. Poner la aplicación en línea (Render)
1. Entra en render.com → **New → Blueprint** → elige tu repositorio (lee `render.yaml`).
2. Escribe `JOAQDA_ADMIN_PASSWORD` (contraseña del usuario `admin`).
3. Espera el build (varios minutos). Te dará una dirección tipo `https://joaqda.onrender.com`.

Los datos se guardan en el disco `/data` (SQLite). **El disco requiere plan de pago.** Alternativa gratuita: borra `plan` y `disk` de `render.yaml`, usa el plan Free y define la variable `DATABASE_URL` con una base PostgreSQL externa (por ejemplo la de Supabase); así los datos no se pierden al reiniciar. El plan gratuito se «duerme» si nadie lo usa y tiene poca memoria: el OCR de PDF grandes puede fallar (ya va con `OCR_WORKERS=1`).

## 4. Enlazar ambas partes
Abre `site/index.html`, pon tu dirección en `const APP_URL = "https://joaqda.onrender.com";`, haz commit y push: la página se republica sola.

## Probar en tu computador (necesitas Docker)
```bash
docker build -t joaqda .
docker run -p 8080:8080 -e JOAQDA_ADMIN_PASSWORD=cambiame -v joaqda-data:/data joaqda
```
Abre http://localhost:8080 (usuario `admin`).

## Variables de entorno
`JOAQDA_ADMIN_PASSWORD`, `DATABASE_URL`, `SECRET_KEY` (si falta, se genera y se guarda en `/data`), `DOMAIN`, `REGISTRATION_ENABLED` (`false` para cerrar registros), `MAX_PROJECT_FILE_MB`, `OCR_DPI`, `OCR_WORKERS`.

## Notas
- Si actualizas JoaQDA y cambia el esquema de la base, el servidor se niega a arrancar hasta que ejecutes `joaqda --database <url> migrate` (haz copia antes).
- `ocr-incluido.zip` (Tesseract para Windows) no se usa aquí: en el servidor el Dockerfile instala Tesseract y Poppler para Linux.
