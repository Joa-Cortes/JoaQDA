"""OCR automático para PDF escaneados e imágenes, sin servicios de IA externos.

Todo corre en la propia máquina con herramientas clásicas: ``pdftoppm``
(Poppler) para rasterizar y ``tesseract`` para reconocer el texto.

Cómo se mantiene rápido:

1. **No se hace OCR de lo que ya es texto.** Cada página del PDF se mira con
   pypdf; solo las páginas sin capa de texto pasan por OCR. Un PDF digital
   no cuesta nada, y uno mixto solo paga por sus páginas escaneadas.
2. **Una página = una tarea, en paralelo.** Cada tarea rasteriza su página en
   escala de grises (PGM, sin compresión) y la reconoce. El número de tareas
   es el de núcleos disponibles.
3. **Tesseract en un solo hilo por proceso** (``OMP_THREAD_LIMIT=1``). Varios
   procesos de Tesseract con OpenMP activo se pisan entre sí y van más lento
   que con un hilo cada uno.
4. **Resolución justa** (200 dpi por defecto) y ``tessedit_do_invert=0``, que
   evita una segunda pasada para texto claro sobre fondo oscuro.

No hay llamadas de red. Si ``tesseract`` o ``pdftoppm`` no están instalados,
el módulo lo dice y el resto de JoaQDA sigue funcionando como antes.
"""

import asyncio
import functools
import io
import logging
import os
import re
import shutil
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor


logger = logging.getLogger(__name__)


IMAGE_EXTENSIONS = ('.png', '.jpg', '.jpeg', '.tif', '.tiff', '.bmp', '.gif', '.webp')


from ..ocr.tools import OcrError, OcrUnavailable, find_tool, status, tess_env as _tess_env  # noqa: E402,F401  (compartidos con el paquete nuevo)


@functools.lru_cache(maxsize=1)
def _installed_langs():
    exe = find_tool('tesseract')
    if not exe:
        raise OcrUnavailable("tesseract is not installed")
    out = subprocess.run([exe, '--list-langs'], capture_output=True, text=True, timeout=20, env=_tess_env())
    return {l.strip() for l in (out.stdout + out.stderr).splitlines()[1:] if l.strip()}


def pick_langs(wanted):
    """'spa+eng' -> solo los idiomas realmente instalados (o 'eng' si ninguno)."""
    have = _installed_langs()
    chosen = [l for l in str(wanted or 'spa').split('+') if l in have]
    return '+'.join(chosen) if chosen else ('eng' if 'eng' in have else sorted(have - {'osd'})[0])


def _workers(config):
    n = int(config.get('OCR_WORKERS') or 0)
    return n if n > 0 else max(1, os.cpu_count() or 1)


def _tesseract(image_path, langs, dpi, timeout):
    cmd = [find_tool('tesseract') or 'tesseract', image_path, 'stdout', '-l', langs, '--dpi', str(dpi),
           '--oem', '1', '--psm', '3', '-c', 'tessedit_do_invert=0']
    env = _tess_env()
    try:
        res = subprocess.run(cmd, capture_output=True, timeout=timeout, env=env)
    except FileNotFoundError:
        raise OcrUnavailable("tesseract is not installed") from None
    except subprocess.TimeoutExpired:
        raise OcrError("OCR took too long and was stopped") from None
    if res.returncode != 0:
        raise OcrError("Tesseract failed: " + res.stderr.decode('utf-8', 'replace')[-300:])
    return res.stdout.decode('utf-8', 'replace')


def _ocr_pdf_page(pdf_path, number, tmp, langs, dpi, timeout):
    """Rasteriza la página ``number`` (desde 1) y devuelve su texto."""
    prefix = os.path.join(tmp, 'p%d' % number)
    try:
        subprocess.run(
            [find_tool('pdftoppm') or 'pdftoppm', '-f', str(number), '-l', str(number), '-r', str(dpi),
             '-gray', '-singlefile', pdf_path, prefix],
            check=True, capture_output=True, timeout=timeout,
        )
    except FileNotFoundError:
        raise OcrUnavailable("pdftoppm (Poppler) is not installed") from None
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
        raise OcrError("Could not read page %d of the PDF" % number) from None
    image = prefix + '.pgm'
    try:
        return _tesseract(image, langs, dpi, timeout)
    finally:
        try:
            os.remove(image)
        except OSError:
            pass


def reflow(text):
    """Quita los saltos de renglón del OCR: un párrafo por bloque.

    Une palabras cortadas con guion al final de renglón (solo si lo que sigue
    empieza en minúscula) y respeta las líneas en blanco como separador.
    """
    paragraphs = []
    for block in re.split(r'\n\s*\n|\f', text):
        block = re.sub(r'(\w)-\n(?=[a-záéíóúñü])', r'\1', block)
        block = re.sub(r'\s*\n\s*', ' ', block).strip()
        if block:
            paragraphs.append(block)
    return '\n\n'.join(paragraphs)


def _pdf_pages(body):
    """Devuelve (lista de textos de capa digital, índices de páginas sin texto)."""
    import pypdf
    reader = pypdf.PdfReader(io.BytesIO(body))
    texts, scanned = [], []
    for i, page in enumerate(reader.pages):
        try:
            t = page.extract_text() or ''
        except Exception:
            t = ''
        texts.append(t)
        if len(t.strip()) < MIN_TEXT_CHARS:
            scanned.append(i)
    return texts, scanned


def _pdf_sync(body, config):
    try:
        texts, scanned = _pdf_pages(body)
    except Exception:
        return None
    if not scanned:
        return None
    langs = pick_langs(config.get('OCR_LANGS', 'spa'))
    dpi = int(config.get('OCR_DPI', 200))
    timeout = int(config.get('OCR_TIMEOUT', 15 * 60))
    tmp = tempfile.mkdtemp(prefix='joaqda_ocr_')
    try:
        pdf_path = os.path.join(tmp, 'in.pdf')
        with open(pdf_path, 'wb') as fp:
            fp.write(body)
        logger.info("OCR: %d of %d pages are scanned (langs=%s, dpi=%d)",
                    len(scanned), len(texts), langs, dpi)
        with ThreadPoolExecutor(max_workers=_workers(config)) as pool:
            futures = {i: pool.submit(_ocr_pdf_page, pdf_path, i + 1, tmp, langs, dpi, timeout)
                       for i in scanned}
            for i, fut in futures.items():
                texts[i] = fut.result()
        return '\n\n'.join(texts)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def _image_sync(body, ext, config):
    langs = pick_langs(config.get('OCR_LANGS', 'spa'))
    tmp = tempfile.mkdtemp(prefix='joaqda_ocr_')
    try:
        path = os.path.join(tmp, 'in' + ext)
        with open(path, 'wb') as fp:
            fp.write(body)
        return _tesseract(path, langs, int(config.get('OCR_DPI', 200)),
                          int(config.get('OCR_TIMEOUT', 15 * 60)))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


async def pdf_text_if_scanned(body, config):
    """Texto de un PDF con páginas escaneadas, o None si no hace falta OCR.

    Las páginas con capa de texto se aprovechan tal cual; solo se reconocen
    las demás. Lanza OcrUnavailable si faltan las herramientas.
    """
    if not config.get('OCR_ENABLED', True):
        return None
    loop = asyncio.get_event_loop()
    text = await loop.run_in_executor(None, _pdf_sync, body, config)
    return None if text is None else reflow(text)


async def image_text(body, ext, config):
    if not config.get('OCR_ENABLED', True):
        raise OcrUnavailable("OCR is disabled")
    loop = asyncio.get_event_loop()
    return reflow(await loop.run_in_executor(None, _image_sync, body, ext, config))


# ───────────────────────── Conservar la apariencia original ─────────────────────────
#
# En vez de convertir el escaneo en un texto plano, se guarda la imagen de cada
# página y se superpone el texto reconocido, línea por línea, con su posición
# (``data-b="x y ancho alto"``, en las unidades de la página). El navegador
# coloca cada línea sobre la imagen; el texto es el que se selecciona y codifica.

PAGE_DISPLAY_DPI = 130
PAGE_JPEG_QUALITY = 78


def parse_tsv(tsv):
    """Líneas de la salida TSV de Tesseract: [{'x','y','w','h','text'}]."""
    lines = {}
    order = []
    for row in tsv.splitlines()[1:]:
        c = row.split('\t')
        if len(c) < 12 or c[0] != '5':          # nivel 5 = palabra
            continue
        text = c[11].strip()
        try:
            conf = float(c[10])
            x, y, w, h = (int(c[6]), int(c[7]), int(c[8]), int(c[9]))
        except ValueError:
            continue
        if not text or conf < 0 or w <= 0 or h <= 0:
            continue
        key = (c[2], c[3], c[4])
        if key not in lines:
            lines[key] = []
            order.append(key)
        lines[key].append((x, y, w, h, text))
    out = []
    for key in order:
        words = lines[key]
        x0 = min(w[0] for w in words)
        y0 = min(w[1] for w in words)
        x1 = max(w[0] + w[2] for w in words)
        y1 = max(w[1] + w[3] for w in words)
        out.append({'x': x0, 'y': y0, 'w': x1 - x0, 'h': y1 - y0,
                    'text': ' '.join(w[4] for w in words)})
    return out


def parse_bbox_layout(xml_text):
    """Páginas de ``pdftotext -bbox-layout``: [(ancho, alto, líneas)]."""
    import xml.etree.ElementTree as ET
    xml_text = re.sub(r'<!DOCTYPE[^>]*>', '', xml_text)
    xml_text = re.sub(r'xmlns="[^"]*"', '', xml_text, count=1)
    root = ET.fromstring(xml_text)
    pages = []
    for page in root.iter('page'):
        lines = []
        for line in page.iter('line'):
            text = ' '.join((w.text or '').strip() for w in line.iter('word')).strip()
            if not text:
                continue
            x0, y0 = float(line.get('xMin')), float(line.get('yMin'))
            x1, y1 = float(line.get('xMax')), float(line.get('yMax'))
            lines.append({'x': x0, 'y': y0, 'w': x1 - x0, 'h': y1 - y0, 'text': text})
        pages.append((float(page.get('width')), float(page.get('height')), lines))
    return pages


def _num(v):
    return ('%.1f' % v).rstrip('0').rstrip('.')


def _esc(t):
    return t.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


def layout_html(pages):
    """HTML de las páginas: ``[(ancho, alto, líneas)]`` → ``<div class="jq-page">…``."""
    out = []
    for n, (w, h, lines) in enumerate(pages, 1):
        out.append('<div class="jq-page" data-page="%d" data-w="%s" data-h="%s">'
                   '<img src="/static/missing.png" data-page="%d" alt="">' % (n, _num(w), _num(h), n))
        for ln in lines:
            out.append('<span class="jq-ol" data-b="%s %s %s %s">%s </span>' % (
                _num(ln['x']), _num(ln['y']), _num(ln['w']), _num(ln['h']), _esc(ln['text'])))
        out.append('</div>')
    return ''.join(out)


def page_name(n, ext='jpg'):
    return 'pagina-%03d.%s' % (n, ext)


def _tesseract_tsv(image_path, langs, dpi, timeout):
    cmd = [find_tool('tesseract') or 'tesseract', image_path, 'stdout', '-l', langs, '--dpi', str(dpi),
           '--oem', '1', '--psm', '3', '-c', 'tessedit_do_invert=0', 'tsv']
    env = _tess_env()
    try:
        res = subprocess.run(cmd, capture_output=True, timeout=timeout, env=env)
    except FileNotFoundError:
        raise OcrUnavailable("tesseract is not installed") from None
    except subprocess.TimeoutExpired:
        raise OcrError("OCR took too long and was stopped") from None
    if res.returncode != 0:
        raise OcrError("Tesseract failed: " + res.stderr.decode('utf-8', 'replace')[-300:])
    return res.stdout.decode('utf-8', 'replace')


def _image_size(path):
    from PIL import Image
    with Image.open(path) as im:
        return im.size


def _layout_pdf_page(pdf_path, number, tmp, langs, dpi, timeout, ocr_it):
    """(ancho, alto, líneas, jpeg) de una página; OCR solo si ``ocr_it``."""
    shown = os.path.join(tmp, 's%d' % number)
    try:
        subprocess.run([find_tool('pdftoppm') or 'pdftoppm', '-f', str(number), '-l', str(number), '-r', str(PAGE_DISPLAY_DPI),
                        '-jpeg', '-jpegopt', 'quality=%d' % PAGE_JPEG_QUALITY, '-singlefile', pdf_path, shown],
                       check=True, capture_output=True, timeout=timeout)
    except FileNotFoundError:
        raise OcrUnavailable("pdftoppm (Poppler) is not installed") from None
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
        raise OcrError("Could not read page %d of the PDF" % number) from None
    with open(shown + '.jpg', 'rb') as fp:
        jpeg = fp.read()
    os.remove(shown + '.jpg')
    if ocr_it:
        prefix = os.path.join(tmp, 'p%d' % number)
        try:
            subprocess.run([find_tool('pdftoppm') or 'pdftoppm', '-f', str(number), '-l', str(number), '-r', str(dpi),
                            '-gray', '-singlefile', pdf_path, prefix],
                           check=True, capture_output=True, timeout=timeout)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
            raise OcrError("Could not read page %d of the PDF" % number) from None
        image = prefix + '.pgm'
        try:
            w, h = _image_size(image)
            lines = parse_tsv(_tesseract_tsv(image, langs, dpi, timeout))
        finally:
            try:
                os.remove(image)
            except OSError:
                pass
        return w, h, lines, jpeg
    try:
        res = subprocess.run([find_tool('pdftotext') or 'pdftotext', '-f', str(number), '-l', str(number), '-bbox-layout', pdf_path, '-'],
                             capture_output=True, timeout=timeout, check=True)
        pages = parse_bbox_layout(res.stdout.decode('utf-8', 'replace'))
        w, h, lines = pages[0]
        return w, h, lines, jpeg
    except (FileNotFoundError, subprocess.CalledProcessError, subprocess.TimeoutExpired,
            IndexError, ValueError, Exception):
        return None


def _layout_pdf_sync(body, config):
    try:
        texts, scanned = _pdf_pages(body)
    except Exception:
        return None
    if scanned and not config.get('OCR_ENABLED', True):
        return None            # hay páginas escaneadas y el OCR está apagado: texto sin más
    # Todo PDF conserva su aspecto: la imagen de cada página con el texto encima (los digitales no pagan OCR).
    langs = pick_langs(config.get('OCR_LANGS', 'spa'))
    dpi = int(config.get('OCR_DPI', 200))
    timeout = int(config.get('OCR_TIMEOUT', 15 * 60))
    tmp = tempfile.mkdtemp(prefix='joaqda_ocr_')
    try:
        pdf_path = os.path.join(tmp, 'in.pdf')
        with open(pdf_path, 'wb') as fp:
            fp.write(body)
        todo = set(scanned)
        with ThreadPoolExecutor(max_workers=_workers(config)) as pool:
            futures = [pool.submit(_layout_pdf_page, pdf_path, i + 1, tmp, langs, dpi, timeout, i in todo)
                       for i in range(len(texts))]
            results = [f.result() for f in futures]
        for i, r in enumerate(results):          # página digital sin geometría → se reconoce
            if r is None:
                results[i] = _layout_pdf_page(pdf_path, i + 1, tmp, langs, dpi, timeout, True)
        pages = [(r[0], r[1], r[2]) for r in results]
        media = [(page_name(i + 1), 'image/jpeg', r[3]) for i, r in enumerate(results)]
        return layout_html(pages), media
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def _layout_image_sync(body, ext, config):
    from PIL import Image
    langs = pick_langs(config.get('OCR_LANGS', 'spa'))
    dpi = int(config.get('OCR_DPI', 200))
    timeout = int(config.get('OCR_TIMEOUT', 15 * 60))
    tmp = tempfile.mkdtemp(prefix='joaqda_ocr_')
    try:
        path = os.path.join(tmp, 'in' + ext)
        with open(path, 'wb') as fp:
            fp.write(body)
        with Image.open(path) as im:
            w, h = im.size
            im = im.convert('RGB')
            scale = min(1.0, 1800.0 / max(w, h))
            if scale < 1:
                im = im.resize((int(w * scale), int(h * scale)))
            buf = io.BytesIO()
            im.save(buf, 'JPEG', quality=PAGE_JPEG_QUALITY)
        lines = parse_tsv(_tesseract_tsv(path, langs, dpi, timeout))
        return layout_html([(w, h, lines)]), [(page_name(1), 'image/jpeg', buf.getvalue())]
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


async def layout_pdf(body, config):
    """(html, [(nombre, mimetype, bytes)]) de un PDF con páginas escaneadas, o None."""
    if not config.get('OCR_KEEP_LAYOUT', True):
        return None
    try:
        import PIL  # noqa: F401
    except ImportError:
        return None
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, _layout_pdf_sync, body, config)


async def layout_image(body, ext, config):
    if not config.get('OCR_ENABLED', True):
        raise OcrUnavailable("OCR is disabled")
    if not config.get('OCR_KEEP_LAYOUT', True):
        return None
    try:
        import PIL  # noqa: F401
    except ImportError:
        return None
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, _layout_image_sync, body, ext, config)
