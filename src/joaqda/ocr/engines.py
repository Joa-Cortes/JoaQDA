"""Motores de reconocimiento. Todos reciben una imagen en gris (numpy) y devuelven líneas con su caja y confianza.
Tesseract va primero (probado, español muy bueno); RapidOCR (redes neuronales, ONNX) se usa solo si está instalado."""
import os
import subprocess
import tempfile
from dataclasses import dataclass

from .tools import OcrError, OcrUnavailable, find_tool, tess_env


@dataclass
class Line:
    x: float
    y: float
    w: float
    h: float
    text: str
    conf: float = 100.0          # 0–100, media de las palabras


# ───────────────────────────── Tesseract ─────────────────────────────

def installed_langs():
    exe = find_tool('tesseract')
    if not exe:
        return set()
    try:
        out = subprocess.run([exe, '--list-langs'], capture_output=True, text=True, timeout=20, env=tess_env())
    except (OSError, subprocess.TimeoutExpired):
        return set()
    return {ln.strip() for ln in out.stdout.splitlines()[1:] if ln.strip()}


def pick_langs(wanted):
    """Idiomas pedidos ('spa+eng') que existen; si ninguno, el primero disponible (osd no cuenta)."""
    have = installed_langs() - {'osd'}
    chosen = [x for x in str(wanted or 'spa').split('+') if x in have]
    if not chosen:
        chosen = ['eng'] if 'eng' in have else sorted(have)[:1]
    if not chosen:
        raise OcrUnavailable("Tesseract has no language data installed")
    return '+'.join(chosen)


def parse_tsv(tsv):
    """Líneas (con confianza media) de la salida TSV de Tesseract, en su orden de lectura."""
    groups, order = {}, []
    for row in tsv.splitlines()[1:]:
        c = row.split('\t')
        if len(c) < 12 or c[0] != '5':
            continue
        text = c[11].strip()
        try:
            conf = float(c[10]); x, y, w, h = int(c[6]), int(c[7]), int(c[8]), int(c[9])
        except ValueError:
            continue
        if not text or conf < 0 or w <= 0 or h <= 0:
            continue
        key = (c[2], c[3], c[4])
        if key not in groups:
            groups[key] = []; order.append(key)
        groups[key].append((x, y, w, h, text, conf))
    out = []
    for key in order:
        ws = groups[key]
        x0 = min(w[0] for w in ws); y0 = min(w[1] for w in ws)
        x1 = max(w[0] + w[2] for w in ws); y1 = max(w[1] + w[3] for w in ws)
        chars = sum(len(w[4]) for w in ws)
        conf = sum(w[5] * len(w[4]) for w in ws) / max(1, chars)
        out.append(Line(x0, y0, x1 - x0, y1 - y0, ' '.join(w[4] for w in ws), conf))
    return out


class Tesseract:
    name = 'tesseract'

    @staticmethod
    def available():
        return bool(find_tool('tesseract'))

    def __init__(self, langs='spa', timeout=900):
        self.langs = pick_langs(langs); self.timeout = timeout

    def recognize(self, gray, dpi=300, psm=3):
        import cv2
        fd, path = tempfile.mkstemp(suffix='.png', prefix='joaqda_ocr_'); os.close(fd)
        try:
            cv2.imwrite(path, gray)
            cmd = [find_tool('tesseract'), path, 'stdout', '-l', self.langs, '--dpi', str(dpi), '--oem', '1',
                   '--psm', str(psm), '-c', 'tessedit_do_invert=0', 'tsv']
            try:
                res = subprocess.run(cmd, capture_output=True, timeout=self.timeout, env=tess_env())
            except FileNotFoundError:
                raise OcrUnavailable("tesseract is not installed") from None
            except subprocess.TimeoutExpired:
                raise OcrError("OCR took too long and was stopped") from None
            if res.returncode != 0:
                raise OcrError("Tesseract failed: " + res.stderr.decode('utf-8', 'replace')[-300:])
            return parse_tsv(res.stdout.decode('utf-8', 'replace'))
        finally:
            try:
                os.remove(path)
            except OSError:
                pass


def detect_turns(gray):
    """Giros de 90° (sentido antihorario, para np.rot90) que dejan la página derecha, según el detector de orientación de Tesseract;
    None si no hay datos de orientación o no está seguro."""
    import cv2
    exe = find_tool('tesseract')
    if not exe or 'osd' not in installed_langs():
        return None
    fd, path = tempfile.mkstemp(suffix='.png', prefix='joaqda_osd_'); os.close(fd)
    try:
        cv2.imwrite(path, gray)
        res = subprocess.run([exe, path, 'stdout', '--psm', '0', '-l', 'osd'], capture_output=True, text=True, timeout=120, env=tess_env())
    except (OSError, subprocess.TimeoutExpired):
        return None
    finally:
        try:
            os.remove(path)
        except OSError:
            pass
    rot = conf = None
    for ln in res.stdout.splitlines():
        if ln.startswith('Rotate:'):
            rot = int(float(ln.split(':')[1]))
        elif ln.startswith('Orientation confidence:'):
            conf = float(ln.split(':')[1])
    if rot is None or conf is None or conf < 1.5:
        return None
    return (4 - rot // 90) % 4


# ───────────────────────────── RapidOCR (opcional) ─────────────────────────────

class RapidOcr:
    """Redes neuronales ONNX (paquete ``rapidocr-onnxruntime``, trae sus modelos y no necesita internet).
    Mejor que Tesseract con fotos y letra irregular. Solo se activa si el paquete está instalado."""
    name = 'rapidocr'
    _engine = None

    @staticmethod
    def available():
        try:
            import rapidocr_onnxruntime  # noqa: F401
            return True
        except ImportError:
            return False

    def __init__(self, langs='spa', timeout=900):
        if not self.available():
            raise OcrUnavailable("rapidocr-onnxruntime is not installed")
        if RapidOcr._engine is None:
            from rapidocr_onnxruntime import RapidOCR
            RapidOcr._engine = RapidOCR()

    def recognize(self, gray, dpi=300, psm=3):
        import cv2
        from .layout import order_lines
        result, _ = RapidOcr._engine(cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR))
        lines = []
        for box, text, conf in (result or []):
            xs = [p[0] for p in box]; ys = [p[1] for p in box]
            if text.strip():
                lines.append(Line(min(xs), min(ys), max(xs) - min(xs), max(ys) - min(ys), text.strip(), float(conf) * 100))
        return order_lines(lines)


ENGINES = {'tesseract': Tesseract, 'rapidocr': RapidOcr}


def available_engines():
    return [n for n, e in ENGINES.items() if e.available()]


def make_engine(config):
    """Motor según ``OCR_ENGINE`` ('auto', 'tesseract' o 'rapidocr'); 'auto' prefiere RapidOCR si está."""
    want = str(config.get('OCR_ENGINE', 'auto')).lower()
    langs = config.get('OCR_LANGS', 'spa'); timeout = int(config.get('OCR_TIMEOUT', 15 * 60))
    names = ['rapidocr', 'tesseract'] if want == 'auto' else [want]
    for n in names:
        cls = ENGINES.get(n)
        if cls and cls.available():
            return cls(langs, timeout)
    raise OcrUnavailable("No OCR engine is installed")
