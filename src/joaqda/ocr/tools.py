"""Herramientas externas (Tesseract, Poppler) y errores del OCR."""
import os
import shutil
import sys


class OcrError(Exception):
    """El reconocimiento falló (archivo ilegible, tiempo agotado…)."""


class OcrUnavailable(OcrError):
    """No hay ningún motor de OCR instalado."""


def _tool_dirs():
    """Carpetas donde buscar además del PATH: ``JOAQDA_OCR_DIR``, la carpeta ``ocr`` junto a la app y rutas típicas de Windows/macOS."""
    dirs = []
    env = os.environ.get('JOAQDA_OCR_DIR')
    if env:
        dirs += [env] + [os.path.join(env, d) for d in ('tesseract', 'poppler', os.path.join('poppler', 'Library', 'bin'),
                                                        os.path.join('poppler', 'bin'))]
    roots = [os.path.dirname(os.path.abspath(sys.argv[0] or '.')), getattr(sys, '_MEIPASS', None),
             os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
    for r in filter(None, roots):
        for sub in ('ocr', os.path.join('..', 'ocr')):
            b = os.path.normpath(os.path.join(r, sub))
            dirs += [b, os.path.join(b, 'tesseract'), os.path.join(b, 'poppler'),
                     os.path.join(b, 'poppler', 'Library', 'bin'), os.path.join(b, 'poppler', 'bin')]
    for pf in filter(None, (os.environ.get('ProgramFiles'), os.environ.get('ProgramFiles(x86)'), os.environ.get('LOCALAPPDATA'))):
        dirs += [os.path.join(pf, 'Tesseract-OCR'), os.path.join(pf, 'Programs', 'Tesseract-OCR'),
                 os.path.join(pf, 'poppler', 'Library', 'bin'), os.path.join(pf, 'poppler', 'bin')]
    dirs += ['/opt/homebrew/bin', '/usr/local/bin', '/opt/local/bin']
    return [d for d in dirs if os.path.isdir(d)]


def find_tool(name):
    """Ruta del ejecutable ``name`` (PATH primero, después las carpetas conocidas) o None."""
    exe = shutil.which(name)
    if exe:
        return exe
    for d in _tool_dirs():
        exe = shutil.which(name, path=d)
        if exe:
            return exe
    return None


def tess_env():
    """Entorno para Tesseract (OMP en 1 hilo y TESSDATA_PREFIX si los datos viajan con el programa)."""
    env = dict(os.environ, OMP_THREAD_LIMIT='1')
    exe = find_tool('tesseract')
    if exe and 'TESSDATA_PREFIX' not in env:
        base = os.path.dirname(exe)
        for cand in (os.path.join(base, 'tessdata'), os.path.join(base, '..', 'tessdata'), base):
            if os.path.isdir(cand) and any(f.endswith('.traineddata') for f in os.listdir(cand)):
                env['TESSDATA_PREFIX'] = os.path.normpath(cand)
                break
    return env


def status():
    """Qué falta para que el OCR funcione ([] = todo listo). Poppler ya no hace falta: los PDF se leen con pdfium."""
    missing = []
    try:
        import numpy, cv2, PIL  # noqa: F401,E401
    except ImportError:
        missing.append('opencv/numpy/pillow')
    try:
        import pypdfium2  # noqa: F401
    except ImportError:
        if not find_tool('pdftoppm'):
            missing.append('pypdfium2|pdftoppm')
    from .engines import available_engines
    if not available_engines():
        missing.append('tesseract')
    return missing
