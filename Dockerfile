FROM python:3.11-slim

ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 DATA_DIR=/data PORT=8080

# OCR (Tesseract en español e inglés) y Poppler para PDF
RUN apt-get update && apt-get install -y --no-install-recommends \
        tesseract-ocr tesseract-ocr-spa tesseract-ocr-eng poppler-utils \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY pyproject.toml README.rst CHANGELOG.md alembic.ini ./
COPY src ./src
COPY locales ./locales
COPY scripts ./scripts
COPY docker ./docker

# Compila las traducciones (.mo) y instala la app en modo editable
RUN pip install babel \
    && sh scripts/dev/update_translations.sh \
    && pip install -e . psycopg2-binary

RUN mkdir -p /data
VOLUME /data
EXPOSE 8080

CMD ["joaqda", "server", "/app/docker/config.py"]
