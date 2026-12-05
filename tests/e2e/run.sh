#!/bin/sh
# Pruebas de navegador (Chromium vía Playwright) contra un servidor simulado.
# Uso: sh tests/e2e/run.sh            (todas)    |    sh tests/e2e/run.sh test_zoom.py
set -eu
cd "$(dirname "$0")"
python3 mock_server.py 8765 >/tmp/joaqda-e2e-server.log 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null || true' EXIT
sleep 1.5
[ $# -eq 0 ] && set -- test_gestos.py test_teclas.py test_zoom.py test_tamano.py test_dialogos.py test_undo.py test_variables.py test_ocr.py
for f in "$@"; do
    curl -s http://127.0.0.1:8765/reset >/dev/null
    echo "== $f"; python3 "$f"
done
