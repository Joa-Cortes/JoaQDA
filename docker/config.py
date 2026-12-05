# Configuración de JoaQDA para servidor (se ejecuta como código Python).
# Todo se controla con variables de entorno; no hace falta editar este archivo.
import os
import secrets

PORT = int(os.environ.get("PORT", "8080"))
BIND_ADDRESS = "0.0.0.0"
BASE_PATH = "/"

# Dominio público (solo para enlaces en correos). Render lo da solo.
DOMAIN = (os.environ.get("DOMAIN")
          or os.environ.get("RENDER_EXTERNAL_HOSTNAME")
          or "localhost:%d" % PORT)

# Datos persistentes (base de datos y clave secreta) van en DATA_DIR.
_DATA = os.environ.get("DATA_DIR", "/data")
os.makedirs(_DATA, exist_ok=True)


def _secret():
    if os.environ.get("SECRET_KEY"):
        return os.environ["SECRET_KEY"]
    path = os.path.join(_DATA, "secret_key")
    if os.path.exists(path):
        return open(path, encoding="utf-8").read().strip()
    key = secrets.token_urlsafe(48)
    with open(path, "w", encoding="utf-8") as fp:
        fp.write(key)
    os.chmod(path, 0o600)
    return key


SECRET_KEY = _secret()

_db = os.environ.get("DATABASE_URL")
if _db:
    # Render/Heroku entregan "postgres://", SQLAlchemy 1.4 pide "postgresql://"
    if _db.startswith("postgres://"):
        _db = "postgresql://" + _db[len("postgres://"):]
    DATABASE = _db
else:
    DATABASE = "sqlite:///" + os.path.join(_DATA, "joaqda.sqlite3")

NAME = "JoaQDA"
EMAIL = os.environ.get("EMAIL", "JoaQDA <joaqda@example.com>")
MAIL_SERVER = {"ssl": False, "host": "localhost", "port": 25}  # sin correo real: el restablecer contraseña no enviará
TOS_FILE = None
COOKIES_PROMPT = False
X_HEADERS = True  # detrás del proxy HTTPS de Render/Fly/etc.
DEFAULT_LANGUAGE = "es"
REGISTRATION_ENABLED = os.environ.get("REGISTRATION_ENABLED", "true").lower() == "true"
MAX_PROJECT_FILE_MB = int(os.environ.get("MAX_PROJECT_FILE_MB", "100"))

OCR_ENABLED = True
OCR_LANGS = "spa+eng"
OCR_DPI = int(os.environ.get("OCR_DPI", "200"))
OCR_WORKERS = int(os.environ.get("OCR_WORKERS", "1"))  # 1 = poca memoria en planes pequeños
