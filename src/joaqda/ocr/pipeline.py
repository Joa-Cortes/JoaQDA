"""Del archivo al HTML con página original + texto encima. Puntos de entrada: ``recognize_image`` y ``recognize_pdf``."""
import asyncio
import os
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field

from . import prepare, render
from .engines import make_engine
from .tools import OcrError, OcrUnavailable

LOW_CONF = 70            # líneas por debajo se marcan para revisar
SCAN_DPI = 300
DIGITAL_DPI = 130        # solo para mostrar las páginas con texto digital


@dataclass
class Result:
    html: str
    media: list
    pages: list = field(default_factory=list)      # por página: {'source': 'digital'|'ocr', 'conf': float, 'photo': bool, 'skew': float, 'turns': int}
    engine: str = ''


def _num(v):
    return ('%.1f' % v).rstrip('0').rstrip('.')


def _esc(t):
    return t.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


def page_name(n, ext='jpg'):
    return 'pagina-%03d.%s' % (n, ext)


def layout_html(pages):
    """``[(ancho, alto, líneas)]`` → ``<div class="jq-page">…`` (la imagen la pone el visor)."""
    out = []
    for n, (w, h, lines) in enumerate(pages, 1):
        out.append('<div class="jq-page" data-page="%d" data-w="%s" data-h="%s">'
                   '<img src="/static/missing.png" data-page="%d" alt="">' % (n, _num(w), _num(h), n))
        for ln in lines:
            low = ln.conf < LOW_CONF
            out.append('<span class="jq-ol%s" data-b="%s %s %s %s"%s>%s </span>' % (
                ' jq-lc' if low else '', _num(ln.x), _num(ln.y), _num(ln.w), _num(ln.h),
                (' data-c="%d"' % round(ln.conf)) if low else '', _esc(ln.text)))
        out.append('</div>')
    return ''.join(out)


def quality(lines):
    """Texto legible reconocido: caracteres ponderados por confianza."""
    return sum(len(l.text) * l.conf for l in lines) / 100.0


def mean_conf(lines):
    chars = sum(len(l.text) for l in lines)
    return sum(len(l.text) * l.conf for l in lines) / chars if chars else 0.0


def clean(lines):
    return [l for l in lines if l.text.strip() and not (l.conf < 25 and len(l.text) < 3)]


def read_page(engine, bgr, config):
    """OCR de una imagen de página: (líneas, ancho, alto, jpeg, info). Prueba giros de 90° si la lectura sale mala."""
    shown, recog, info = prepare.prepare(bgr)
    dpi = int(config.get('OCR_DPI', SCAN_DPI))
    lines = clean(engine.recognize(recog, dpi))
    turns = info.get('turns', 0)
    if mean_conf(lines) < 65 or len(lines) < 3:                 # ¿página girada? (foto en horizontal, hoja al revés)
        best = (quality(lines), 0, lines)
        for t in (1, 3, 2):
            cand = clean(engine.recognize(prepare.rotate90(recog, t), dpi))
            if quality(cand) > best[0] * 1.25 + 20:
                best = (quality(cand), t, cand)
        if best[1]:
            turns = (turns + best[1]) % 4; lines = best[2]
            recog = prepare.rotate90(recog, best[1]); shown = prepare.rotate90(shown, best[1])
    h, w = recog.shape[:2]
    info.update(conf=mean_conf(lines), turns=turns, source='ocr')
    return lines, w, h, prepare.shown_jpeg(shown, int(config.get('OCR_JPEG_QUALITY', 80))), info


def _image_sync(body, config):
    engine = make_engine(config)
    bgr = prepare.load_bgr(body)
    lines, w, h, jpeg, info = read_page(engine, bgr, config)
    return Result(layout_html([(w, h, lines)]), [(page_name(1), 'image/jpeg', jpeg)], [info], engine.name)


def _pdf_sync(body, config):
    pdf = render.open_pdf(body)
    if pdf is None:
        return None
    n = len(pdf)
    results = [None] * n
    jobs = []
    engine = None
    for i in range(n):
        lines, nchars = render.page_text_lines(pdf, i, DIGITAL_DPI)
        if nchars >= 25 and lines:               # texto digital: se usa tal cual (sin gastar OCR)
            bgr = render.render_page(pdf, i, DIGITAL_DPI)
            h, w = bgr.shape[:2]
            results[i] = (lines, w, h, prepare.shown_jpeg(bgr, int(config.get('OCR_JPEG_QUALITY', 80))), {'source': 'digital', 'conf': 100.0, 'photo': False, 'skew': 0.0, 'turns': 0})
        else:
            if not config.get('OCR_ENABLED', True):
                raise OcrUnavailable("OCR is disabled")
            if engine is None:
                engine = make_engine(config)
            jobs.append((i, render.render_page(pdf, i, int(config.get('OCR_DPI', SCAN_DPI)))))
    if jobs:
        workers = int(config.get('OCR_WORKERS', 0)) or max(1, min(4, (os.cpu_count() or 2) - 1))
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futs = [(i, pool.submit(read_page, engine, prepare.limit(bgr, prepare.MAX_SIDE), config)) for i, bgr in jobs]
            for i, f in futs:
                results[i] = f.result()
    pages = [(r[1], r[2], r[0]) for r in results]
    media = [(page_name(i + 1), 'image/jpeg', r[3]) for i, r in enumerate(results)]
    return Result(layout_html(pages), media, [r[4] for r in results], engine.name if engine else 'pdf')


async def recognize_image(body, ext, config):
    if not config.get('OCR_ENABLED', True):
        raise OcrUnavailable("OCR is disabled")
    return await asyncio.get_event_loop().run_in_executor(None, _image_sync, body, config)


async def recognize_pdf(body, config):
    """Result de un PDF (todas sus páginas: digitales con su texto, escaneadas con OCR) o None si pdfium no está."""
    return await asyncio.get_event_loop().run_in_executor(None, _pdf_sync, body, config)
