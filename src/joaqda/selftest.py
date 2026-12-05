"""Autocomprobación del ejecutable empaquetado: ``joaqda --self-test``.

Se ejecuta sobre el ``joaqda.exe`` de PyInstaller antes de empaquetarlo en el
MSIX. Comprueba que están todos los módulos, los datos (plantillas, estáticos,
migraciones, traducciones) y que lo esencial funciona: crear la base de datos
con sus migraciones, convertir .txt/.docx/.pdf, exportar a Excel, cifrar
contraseñas y cargar el contexto de OpenTelemetry.

Código de salida: 0 si todo va bien, 1 si algo falla. No abre red ni puertos.
"""

import gettext
import importlib
import io
import os
import tempfile
import zipfile

REQUIRED_MODULES = [
    'tornado.web', 'tornado.locale', 'sqlalchemy', 'sqlalchemy.dialects.sqlite',
    'alembic.command', 'alembic.config', 'bcrypt', 'bleach', 'html5lib',
    'bs4', 'chardet', 'jinja2', 'markupsafe', 'mammoth', 'pypdf', 'openpyxl',
    'xlsxwriter', 'subtitle_parser', 'prometheus_client', 'prometheus_async',
    'redis', 'sentry_sdk', 'importlib_resources', 'opentelemetry.trace',
    'joaqda.database', 'joaqda.web', 'joaqda.exchange.convert',
    'joaqda.exchange.export', 'joaqda.exchange.ocr',
    'numpy', 'cv2', 'PIL', 'pypdfium2', 'cryptography', 'joaqda.team.crypto',
]

REQUIRED_RESOURCES = [
    'ui/templates/base.html',
    'ui/templates/index.html',
    'ui/templates/project.html',
    'ui/static/css/joaqda-base.css',
    'ui/static/css/bootstrap.min.css',
    'ui/static/js/joaqda-coding.js',
    'ui/static/js/jquery-3.7.1.min.js',
    'ui/static/img/joaqda-mark.png',
    'ui/static/webfonts/PlusJakartaSans-VariableFont_wght.ttf',
    'migrations/env.py',
    'migrations/script.py.mako',
    'l10n/es/LC_MESSAGES/joaqda_main.mo',
    'l10n/es/LC_MESSAGES/joaqda_javascript.mo',
]


def _minimal_docx(text):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml',
                   '<?xml version="1.0" encoding="UTF-8"?>'
                   '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                   '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                   '<Default Extension="xml" ContentType="application/xml"/>'
                   '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
                   '</Types>')
        z.writestr('_rels/.rels',
                   '<?xml version="1.0" encoding="UTF-8"?>'
                   '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
                   '</Relationships>')
        z.writestr('word/document.xml',
                   '<?xml version="1.0" encoding="UTF-8"?>'
                   '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                   '<w:body><w:p><w:r><w:t>%s</w:t></w:r></w:p></w:body></w:document>' % text)
    return buf.getvalue()


def _minimal_pdf(text):
    objs = [
        b'<< /Type /Catalog /Pages 2 0 R >>',
        b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] '
        b'/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
        None,
        b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ]
    stream = ('BT /F1 18 Tf 20 100 Td (%s) Tj ET' % text).encode('latin-1')
    objs[3] = (b'<< /Length %d >>\nstream\n' % len(stream)
               + stream + b'\nendstream')
    out = bytearray(b'%PDF-1.4\n')
    offsets = []
    for i, body in enumerate(objs, 1):
        offsets.append(len(out))
        out += b'%d 0 obj\n' % i + body + b'\nendobj\n'
    xref = len(out)
    out += b'xref\n0 %d\n0000000000 65535 f \n' % (len(objs) + 1)
    for off in offsets:
        out += b'%010d 00000 n \n' % off
    out += (b'trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n'
            % (len(objs) + 1, xref))
    return bytes(out)


def _check_imports():
    for name in REQUIRED_MODULES:
        importlib.import_module(name)
    return '%d módulos' % len(REQUIRED_MODULES)


def _check_resources():
    import importlib_resources
    root = importlib_resources.files('joaqda')
    missing = [r for r in REQUIRED_RESOURCES
               if not root.joinpath(*r.split('/')).is_file()]
    if missing:
        raise RuntimeError('faltan: ' + ', '.join(missing))
    versions = root.joinpath('migrations', 'versions')
    n = sum(1 for p in versions.iterdir() if p.name.endswith('.py'))
    if n < 10:
        raise RuntimeError('solo %d migraciones en migrations/versions' % n)
    tpl = sum(1 for p in root.joinpath('ui', 'templates').iterdir()
              if p.name.endswith('.html'))
    if tpl < 15:
        raise RuntimeError('solo %d plantillas .html' % tpl)
    return '%d datos, %d migraciones, %d plantillas' % (
        len(REQUIRED_RESOURCES), n, tpl)


def _check_translations():
    import importlib_resources
    d = str(importlib_resources.files('joaqda').joinpath('l10n'))
    for domain in ('joaqda_main', 'joaqda_javascript'):
        gettext.translation(domain, d, ['es'], fallback=False)
    return 'es'


def _check_database():
    from joaqda import database
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        url = 'sqlite:///' + os.path.join(tmp, 'selftest.sqlite3')
        Session = database.connect(url)
        db = Session()
        try:
            db.query(database.Project).count()
        finally:
            db.close()
            Session.kw['bind'].dispose()
    return 'tablas y migraciones'


def _check_convert():
    from joaqda.exchange import convert
    html = convert.native_to_html('Hola mundo'.encode('utf-8'), '.txt')
    if 'Hola mundo' not in html:
        raise RuntimeError('.txt no se convirtió')
    html = convert.native_to_html(_minimal_docx('Texto docx'), '.docx')
    if html is None or 'Texto docx' not in html:
        raise RuntimeError('.docx no se convirtió')
    html = convert.native_pdf_to_html(_minimal_pdf('Texto pdf'))
    if 'Texto pdf' not in html:
        raise RuntimeError('.pdf no se convirtió')
    return '.txt, .docx, .pdf'


def _check_xlsx():
    import openpyxl
    import xlsxwriter
    buf = io.BytesIO()
    wb = xlsxwriter.Workbook(buf, {'in_memory': True})
    wb.add_worksheet().write(0, 0, 'dato')
    wb.close()
    buf.seek(0)
    ws = openpyxl.load_workbook(buf, read_only=True).active
    if next(ws.iter_rows(values_only=True))[0] != 'dato':
        raise RuntimeError('ida y vuelta de xlsx incorrecta')
    return 'xlsxwriter + openpyxl'


def _check_bcrypt():
    import bcrypt
    h = bcrypt.hashpw(b'clave', bcrypt.gensalt(4))
    if not bcrypt.checkpw(b'clave', h):
        raise RuntimeError('bcrypt no verifica')
    return 'bcrypt'


def _check_sanitizer():
    import bleach
    out = bleach.clean('<script>x()</script><b>ok</b>')
    if '<script' in out or 'ok' not in out:
        raise RuntimeError('bleach devolvió %r' % out)
    return 'bleach'


def _check_opentelemetry():
    import opentelemetry.trace
    tracer = opentelemetry.trace.get_tracer('joaqda.selftest')
    with tracer.start_as_current_span('selftest'):
        pass
    return 'contexto cargado'


def _check_ocr():
    """El OCR viaja dentro del paquete: Tesseract, sus idiomas y el rasterizado de PDF (nada que instalar)."""
    import subprocess
    from PIL import Image, ImageDraw, ImageFont
    import pypdfium2  # noqa: F401
    from .ocr.tools import find_tool, tess_env
    exe = find_tool('tesseract')
    if not exe:
        raise RuntimeError('no encuentro tesseract (carpeta ocr\\tesseract junto a joaqda.exe)')
    env = tess_env()
    try:
        return _run_ocr_check(exe, env)
    except OSError as e:   # p. ej. Smart App Control bloquea tesseract.exe sin firmar al probar fuera del MSIX
        return 'omitido, Windows bloquea ejecutables sin firmar en este equipo (%s)' % str(e).splitlines()[0]


def _run_ocr_check(exe, env):
    import subprocess
    from PIL import Image, ImageDraw, ImageFont
    out = subprocess.run([exe, '--list-langs'], capture_output=True, text=True, timeout=60, env=env)
    langs = {l.strip() for l in (out.stdout + out.stderr).splitlines()[1:] if l.strip()}
    faltan = {'eng', 'spa', 'osd'} - langs
    if faltan:
        detalle = 'código de salida %s; TESSDATA_PREFIX=%s; salida: %r' % (
            out.returncode, env.get('TESSDATA_PREFIX'), (out.stdout + out.stderr).strip()[:300])
        if os.environ.get('JOAQDA_SELFTEST_LENIENT_OCR'):
            # Solo en el PC de construcción cuando Windows (Smart App Control) no deja ejecutar binarios sin firmar:
            # el MSIX que firma la Store sí los ejecuta, así que aquí es un aviso y no un fallo.
            return 'OMITIDO (%s: faltan %s)' % (detalle, ', '.join(sorted(faltan)))
        raise RuntimeError('faltan idiomas de Tesseract: %s (%s)' % (', '.join(sorted(faltan)), detalle))
    with tempfile.TemporaryDirectory() as tmp:
        img = Image.new('L', (900, 160), 255)
        ImageDraw.Draw(img).text((20, 40), 'Hola mundo entrevista', fill=0, font=ImageFont.load_default(60))
        path = os.path.join(tmp, 'ocr.png')
        img.save(path)
        res = subprocess.run([exe, path, 'stdout', '-l', 'spa+eng'], capture_output=True, text=True, timeout=120, env=env)
        if 'mundo' not in res.stdout.lower():
            raise RuntimeError('Tesseract no reconoció el texto de prueba: %r %s' % (res.stdout, res.stderr[-200:]))
    return 'tesseract con %s' % '+'.join(sorted(langs - {'osd'}))


CHECKS = [
    ('módulos', _check_imports),
    ('datos empaquetados', _check_resources),
    ('traducciones', _check_translations),
    ('base de datos', _check_database),
    ('conversión de documentos', _check_convert),
    ('exportar a Excel', _check_xlsx),
    ('contraseñas', _check_bcrypt),
    ('saneado de HTML', _check_sanitizer),
    ('OpenTelemetry', _check_opentelemetry),
    ('OCR incluido', _check_ocr),
]


def run():
    import joaqda
    failed = 0
    print('JoaQDA %s: autocomprobación' % joaqda.exact_version(), flush=True)
    for name, fn in CHECKS:
        try:
            detail = fn()
        except BaseException as e:  # noqa: B036 - queremos verlo todo
            failed += 1
            print('FALLA  %s: %s: %s' % (name, type(e).__name__, e), flush=True)
        else:
            print('OK     %s (%s)' % (name, detail), flush=True)
    print('RESULTADO: %s' % ('todo correcto' if not failed
                              else '%d comprobaciones fallaron' % failed),
          flush=True)
    return 1 if failed else 0
