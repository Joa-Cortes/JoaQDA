"""Páginas de un PDF como imágenes y texto digital con su geometría, sin Poppler (usa pdfium, que viene en el paquete pypdfium2)."""
import os
import subprocess
import tempfile

import numpy as np

from .engines import Line
from .tools import OcrError, OcrUnavailable, find_tool


def open_pdf(body):
    try:
        import pypdfium2 as pdfium
    except ImportError:
        return None
    try:
        return pdfium.PdfDocument(body)
    except Exception as e:
        raise OcrError("Could not read the PDF: %s" % e) from None


def render_page(pdf, number, dpi):
    """Página ``number`` (0..n-1) como imagen BGR a ``dpi``."""
    import cv2
    page = pdf[number]
    bmp = page.render(scale=dpi / 72.0)
    arr = bmp.to_numpy()
    return cv2.cvtColor(arr, cv2.COLOR_RGB2BGR) if arr.shape[2] == 3 else cv2.cvtColor(arr, cv2.COLOR_RGBA2BGR)


def render_page_poppler(path, number, dpi):
    import cv2
    exe = find_tool('pdftoppm')
    if not exe:
        raise OcrUnavailable("Neither pypdfium2 nor pdftoppm are available")
    with tempfile.TemporaryDirectory() as tmp:
        prefix = os.path.join(tmp, 'p')
        subprocess.run([exe, '-f', str(number + 1), '-l', str(number + 1), '-r', str(dpi), '-png', '-singlefile', path, prefix],
                       check=True, capture_output=True, timeout=300)
        return cv2.imread(prefix + '.png')


def page_text_lines(pdf, number, dpi):
    """Líneas del texto digital de la página (coordenadas en píxeles a ``dpi``) o [] si no tiene texto seleccionable."""
    page = pdf[number]
    tp = page.get_textpage()
    n = tp.count_chars()
    if n < 3:
        return [], 0
    k = dpi / 72.0; height = page.get_size()[1]
    chars = []
    for i in range(n):
        ch = tp.get_text_range(i, 1)
        l, b, r, t = tp.get_charbox(i)
        chars.append((ch, l * k, (height - t) * k, r * k, (height - b) * k))
    lines, cur = [], []
    def flush():
        txt = ''.join(c[0] for c in cur).replace('\r', '').replace('\n', ' ').strip()
        vis = [c for c in cur if c[0].strip() and c[3] > c[1]]
        if txt and vis:
            x0 = min(c[1] for c in vis); x1 = max(c[3] for c in vis); y0 = min(c[2] for c in vis); y1 = max(c[4] for c in vis)
            lines.append(Line(x0, y0, x1 - x0, y1 - y0, ' '.join(txt.split()), 100.0))
    for c in chars:
        if c[0] in ('\n', '\r'):
            flush(); cur = []
            continue
        if cur:
            last = [p for p in cur if p[0].strip()]
            if last and c[0].strip():
                ref = last[-1]; hh = max(1.0, ref[4] - ref[2])
                if abs((c[2] + c[4]) / 2 - (ref[2] + ref[4]) / 2) > hh * 0.6 or c[1] < ref[1] - hh * 3:   # cambio de renglón o de columna
                    flush(); cur = []
        cur.append(c)
    flush()
    return lines, len([c for c in chars if c[0].strip()])


def page_size_px(pdf, number, dpi):
    w, h = pdf[number].get_size()
    return w * dpi / 72.0, h * dpi / 72.0
