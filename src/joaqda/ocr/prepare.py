"""Preparación de la imagen: recortar la hoja de una foto, enderezar, quitar sombras y dar al texto un tamaño que el motor lea bien.
Dos salidas con la MISMA geometría: ``shown`` (color, lo que ve la persona) y ``recog`` (gris limpio, solo para reconocer)."""
import io

import cv2
import numpy as np

MAX_SIDE = 3200          # las fotos de celular son enormes: más no aporta
SHOWN_SIDE = 1800        # lado mayor de la imagen que se guarda y se muestra
MIN_CHAR_H = 13.0        # por debajo, se amplía (Tesseract lee mal letra más chica)
TARGET_CHAR_H = 17.0     # alto medio al que se amplía
MAX_CHAR_H = 40.0        # por encima, se reduce (más lento y sin ganancia)


def load_bgr(body):
    """Imagen BGR desde bytes (respeta la orientación EXIF del celular)."""
    from PIL import Image, ImageOps
    with Image.open(io.BytesIO(body)) as im:
        im = ImageOps.exif_transpose(im).convert('RGB')
        a = np.array(im)
    bgr = cv2.cvtColor(a, cv2.COLOR_RGB2BGR)
    return limit(bgr, MAX_SIDE)


def limit(img, side):
    h, w = img.shape[:2]
    k = side / float(max(h, w))
    return cv2.resize(img, (int(w * k), int(h * k)), interpolation=cv2.INTER_AREA) if k < 1 else img


def _order(pts):
    pts = np.array(pts, dtype=np.float32).reshape(4, 2)
    s = pts.sum(axis=1); d = np.diff(pts, axis=1).ravel()
    return np.float32([pts[np.argmin(s)], pts[np.argmin(d)], pts[np.argmax(s)], pts[np.argmax(d)]])   # tl, tr, br, bl


def find_page_quad(bgr):
    """Esquinas de la hoja si la foto la muestra rodeada de fondo (mesa, mano); None si la imagen ya ES la hoja."""
    h, w = bgr.shape[:2]
    k = 700.0 / max(h, w)
    small = cv2.resize(bgr, (int(w * k), int(h * k)), interpolation=cv2.INTER_AREA)
    gray = cv2.GaussianBlur(cv2.cvtColor(small, cv2.COLOR_BGR2GRAY), (7, 7), 0)
    area_img = small.shape[0] * small.shape[1]
    best, best_area = None, 0
    masks = []
    _, otsu = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU); masks.append(otsu)
    masks.append(cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 101, -8))
    edges = cv2.Canny(gray, 40, 120); masks.append(cv2.dilate(edges, np.ones((5, 5), np.uint8), iterations=2))
    for m in masks:
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8), iterations=2)
        cnts, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for c in sorted(cnts, key=cv2.contourArea, reverse=True)[:3]:
            a = cv2.contourArea(c)
            if a < 0.25 * area_img or a > 0.97 * area_img:
                continue
            hull = cv2.convexHull(c); peri = cv2.arcLength(hull, True)
            for eps in (0.02, 0.03, 0.05):
                ap = cv2.approxPolyDP(hull, eps * peri, True)
                if len(ap) == 4:
                    a4 = cv2.contourArea(ap)
                    if a4 > best_area:
                        best, best_area = ap.reshape(4, 2) / k, a4
                    break
    return _order(best) if best is not None else None


def warp(bgr, quad):
    tl, tr, br, bl = quad
    W = int(max(np.linalg.norm(tr - tl), np.linalg.norm(br - bl))); H = int(max(np.linalg.norm(bl - tl), np.linalg.norm(br - tr)))
    if W < 200 or H < 200:
        return bgr
    M = cv2.getPerspectiveTransform(quad, np.float32([[0, 0], [W - 1, 0], [W - 1, H - 1], [0, H - 1]]))
    return cv2.warpPerspective(bgr, M, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def flatten(gray):
    """Quita sombras y degradados de luz dividiendo por el fondo estimado; deja el papel blanco y el texto oscuro."""
    k = max(15, (min(gray.shape) // 25) | 1)
    bg = cv2.dilate(gray, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))      # fondo = lo más claro cercano
    bg = cv2.medianBlur(bg, k | 1)
    out = cv2.divide(gray, np.maximum(bg, 1), scale=255)
    lo, hi = np.percentile(out, (1, 90))
    return np.clip((out.astype(np.float32) - lo) * (255.0 / max(1.0, hi - lo)), 0, 255).astype(np.uint8)


def _ink(gray):
    small = cv2.resize(gray, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA) if max(gray.shape) > 1600 else gray
    _, bw = cv2.threshold(small, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    return bw


def estimate_skew(gray):
    """Ángulo (grados) que hay que girar para que las líneas de texto queden horizontales, o 0."""
    bw = _ink(gray)
    h, w = bw.shape
    if bw.sum() < 255 * 200:
        return 0.0
    c = (w / 2.0, h / 2.0)
    def score(a):
        r = cv2.warpAffine(bw, cv2.getRotationMatrix2D(c, a, 1.0), (w, h), flags=cv2.INTER_NEAREST)
        p = r.sum(axis=1).astype(np.float64)
        return float(np.sum(np.diff(p) ** 2))
    coarse = max(np.arange(-15, 15.01, 1.0), key=score)
    best = max(np.arange(coarse - 1, coarse + 1.01, 0.1), key=score)
    return float(best) if abs(best) >= 0.25 else 0.0


def rotate(img, angle, fill):
    if not angle:
        return img
    h, w = img.shape[:2]
    return cv2.warpAffine(img, cv2.getRotationMatrix2D((w / 2.0, h / 2.0), angle, 1.0), (w, h), flags=cv2.INTER_CUBIC,
                          borderMode=cv2.BORDER_CONSTANT, borderValue=fill)


def char_height(gray):
    """Alto mediano de los componentes de tinta (≈ tamaño de letra) en px, o None."""
    bw = _ink(gray)
    f = gray.shape[0] / float(bw.shape[0])
    n, _, st, _ = cv2.connectedComponentsWithStats(bw, connectivity=8)
    hs = [st[i, cv2.CC_STAT_HEIGHT] for i in range(1, n)
          if 4 <= st[i, cv2.CC_STAT_HEIGHT] <= bw.shape[0] / 6 and st[i, cv2.CC_STAT_AREA] >= 6 and st[i, cv2.CC_STAT_WIDTH] <= bw.shape[1] / 4]
    return float(np.median(hs)) * f if len(hs) >= 20 else None


def scale_for_ocr(gray):
    """Amplía la letra muy chica y reduce la enorme; en el rango cómodo no toca la imagen (ampliar de más empeora la lectura)."""
    ch = char_height(gray)
    if not ch:
        return gray
    if ch < MIN_CHAR_H:
        k = min(3.0, TARGET_CHAR_H / ch)
    elif ch > MAX_CHAR_H:
        k = max(0.4, TARGET_CHAR_H * 1.5 / ch)
    else:
        return gray
    return cv2.resize(gray, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC if k > 1 else cv2.INTER_AREA)


def prepare(bgr, upright=True):
    """(shown_bgr, recog_gray, info) de una imagen de página o de una foto. ``upright``: corrige giros de 90°/180° con el detector de orientación."""
    info = {'photo': False, 'skew': 0.0, 'turns': 0}
    if upright:
        from .engines import detect_turns
        small = limit(cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY), 1600)
        t = detect_turns(flatten(small))
        if t:
            bgr = rotate90(bgr, t); info['turns'] = t
    quad = find_page_quad(bgr)
    if quad is not None:
        bgr = warp(bgr, quad); info['photo'] = True
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    flat = flatten(gray)
    ang = estimate_skew(flat)
    if ang:
        info['skew'] = ang
        bgr = rotate(bgr, ang, tuple(int(v) for v in np.median(bgr.reshape(-1, 3), axis=0)))
        flat = rotate(flat, ang, 255)
    recog = scale_for_ocr(flat)
    return bgr, recog, info


def shown_jpeg(bgr, quality=80):
    ok, buf = cv2.imencode('.jpg', limit(bgr, SHOWN_SIDE), [cv2.IMWRITE_JPEG_QUALITY, quality])
    return buf.tobytes()


def rotate90(img, quarter_turns):
    return np.ascontiguousarray(np.rot90(img, quarter_turns))
