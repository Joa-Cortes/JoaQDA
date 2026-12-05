"""Banco de pruebas de OCR: páginas sintéticas con texto conocido (verdad de referencia) y degradaciones reales de celular.
Escribe tests/ocr_corpus/<caso>.png y <caso>.txt. Uso: python3 scripts/dev/make_ocr_corpus.py"""
import os, glob, random
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'tests', 'ocr_corpus')
os.makedirs(OUT, exist_ok=True)
random.seed(7); np.random.seed(7)
FONTS = [f for f in glob.glob('/usr/share/fonts/**/*.ttf', recursive=True) if 'Bold' not in f and 'Italic' not in f and 'Mono' not in f]
SERIF = next((f for f in FONTS if 'Serif' in f or 'serif' in f), FONTS[0]); SANS = next((f for f in FONTS if 'Sans' in f), FONTS[0])
P = ["Cuando llegué a la ciudad no conocía a nadie y sentí mucho miedo por todo lo que venía.",
     "Mi familia me ayudó con el trabajo, pero el primer año fue muy duro para todos nosotros.",
     "Hoy miro atrás y entiendo que aquel esfuerzo valió la pena, aunque todavía duele recordarlo.",
     "La comunidad se organizó en torno a la olla comunitaria, donde cada vecino aportaba lo que tenía.",
     "Entrevistador: ¿Qué cambió después de la mudanza? Participante: Cambió todo, hasta la forma de saludar."]
def wrap(draw, text, font, width):
    words, lines, cur = text.split(), [], ''
    for w in words:
        t = (cur + ' ' + w).strip()
        if draw.textlength(t, font=font) <= width: cur = t
        else: lines.append(cur); cur = w
    return lines + [cur]
def page(paragraphs, cols=1, size=26, font=SERIF, W=1240, H=1754, margin=110):
    im = Image.new('RGB', (W, H), 'white'); d = ImageDraw.Draw(im); f = ImageFont.truetype(font, size)
    colw = (W - 2 * margin - (cols - 1) * 60) // cols; gt = []
    for c in range(cols):
        y = margin
        for t in paragraphs[c::cols] if cols > 1 else paragraphs:
            for ln in wrap(d, t, f, colw):
                d.text((margin + c * (colw + 60), y), ln, fill=(20, 20, 20), font=f); y += int(size * 1.5)
            y += size
        gt.append(' '.join(paragraphs[c::cols] if cols > 1 else paragraphs))
    return im, ' '.join(gt)
def table_page():
    W, H = 1240, 900; im = Image.new('RGB', (W, H), 'white'); d = ImageDraw.Draw(im); f = ImageFont.truetype(SANS, 26)
    rows = [['Código', 'Frecuencia', 'Documentos'], ['Miedo', '14', '5'], ['Familia', '22', '7'], ['Trabajo', '9', '4'], ['Comunidad', '17', '6']]
    x0, y0, cw, rh = 110, 120, 330, 70
    for r, row in enumerate(rows):
        for c, cell in enumerate(row):
            d.rectangle([x0 + c * cw, y0 + r * rh, x0 + (c + 1) * cw, y0 + (r + 1) * rh], outline=(30, 30, 30), width=2)
            d.text((x0 + c * cw + 18, y0 + r * rh + 20), cell, fill=(20, 20, 20), font=f)
    return im, ' '.join(' '.join(r) for r in rows)
def phone(im, angle=4.0, shadow=0.45, noise=9, blur=1.2, persp=0.05, shrink=2 / 3):
    a = np.array(im.convert('RGB')); h, w = a.shape[:2]
    pad = 120; canvas = np.full((h + 2 * pad, w + 2 * pad, 3), (70, 80, 90), np.uint8); canvas[pad:pad + h, pad:pad + w] = a
    H, W = canvas.shape[:2]
    src = np.float32([[0, 0], [W, 0], [W, H], [0, H]])
    dst = np.float32([[W * persp, H * 0.02], [W * (1 - persp * .4), 0], [W, H * (1 - persp)], [0, H]])
    M = cv2.getPerspectiveTransform(src, dst); canvas = cv2.warpPerspective(canvas, M, (W, H), borderValue=(60, 70, 80))
    R = cv2.getRotationMatrix2D((W / 2, H / 2), angle, 1.0); canvas = cv2.warpAffine(canvas, R, (W, H), borderValue=(60, 70, 80))
    gx = np.linspace(1 - shadow, 1, W)[None, :, None]; gy = np.linspace(1, 1 - shadow * .5, H)[:, None, None]
    canvas = (canvas * gx * gy).astype(np.float32)
    canvas += np.random.normal(0, noise, canvas.shape); canvas = np.clip(canvas, 0, 255).astype(np.uint8)
    canvas = cv2.GaussianBlur(canvas, (0, 0), blur)
    return cv2.resize(canvas, (int(W * shrink), int(H * shrink)), interpolation=cv2.INTER_AREA)   # foto de ~1100 px de ancho (celular baja de resolución)
def save(name, im, gt):
    (im if isinstance(im, Image.Image) else Image.fromarray(im[:, :, ::-1] if False else im)).save(os.path.join(OUT, name + '.png'))
    open(os.path.join(OUT, name + '.txt'), 'w').write(gt)
im, gt = page(P[:4]); save('limpio', im, gt)
im, gt = page(P, cols=2, size=24, W=1600, H=900); save('dos_columnas', im, gt)
im, gt = table_page(); save('tabla', im, gt)
im, gt = page(P[:4]); save('foto_celular', phone(im), gt)
im, gt = page(P[:4], size=26); save('foto_dificil', phone(im, angle=-7, shadow=0.6, noise=14, blur=1.5, persp=0.09, shrink=0.85), gt)
im, gt = page(P[:4], size=22); save('foto_limite', phone(im, angle=-7, shadow=0.6, noise=16, blur=1.8, persp=0.09), gt)   # letra de ~10 px: ningún motor local clásico llega
print(sorted(os.listdir(OUT)))
