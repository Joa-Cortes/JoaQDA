"""Motor de OCR nuevo: preparación de imagen, orden de lectura, orientación y exactitud sobre el banco de pruebas."""
import asyncio
import os
import re
import html

import pytest

np = pytest.importorskip('numpy')
cv2 = pytest.importorskip('cv2')
from joaqda.ocr import engines, layout, pipeline, prepare  # noqa: E402
from joaqda.ocr.engines import Line  # noqa: E402

CORPUS = os.path.join(os.path.dirname(__file__), 'ocr_corpus')
needs_tesseract = pytest.mark.skipif(not engines.Tesseract.available(), reason='tesseract no está instalado')


def norm(s):
    return re.sub(r'\s+', ' ', s).strip()


def cer(ref, hyp):
    prev = list(range(len(hyp) + 1))
    for i, a in enumerate(ref, 1):
        cur = [i]
        for j, b in enumerate(hyp, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a != b)))
        prev = cur
    return prev[-1] / max(1, len(ref))


def text_of(h):
    h = re.sub(r'<(br|/p|/div)[^>]*>', ' ', h)
    return norm(html.unescape(re.sub(r'<[^>]+>', ' ', h)))


def run(name):
    body = open(os.path.join(CORPUS, name + '.png'), 'rb').read()
    res = asyncio.run(pipeline.recognize_image(body, '.png', {}))
    ref = norm(open(os.path.join(CORPUS, name + '.txt')).read())
    return res, 1 - cer(ref, text_of(res.html))


def test_parse_tsv_groups_words_into_lines():
    tsv = 'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n' \
          '5\t1\t1\t1\t1\t1\t10\t20\t30\t12\t96\tHola\n5\t1\t1\t1\t1\t2\t45\t20\t40\t12\t90\tmundo\n5\t1\t1\t1\t2\t1\t10\t40\t50\t12\t80\tfin\n'
    lines = engines.parse_tsv(tsv)
    assert [l.text for l in lines] == ['Hola mundo', 'fin']
    assert (lines[0].x, lines[0].y, lines[0].w) == (10, 20, 75)


def test_order_lines_reads_columns_top_to_bottom():
    a = [Line(50, 10, 200, 20, 'A1'), Line(50, 40, 200, 20, 'A2')]
    b = [Line(400, 10, 200, 20, 'B1'), Line(400, 40, 200, 20, 'B2')]
    assert [l.text for l in layout.order_lines([b[0], a[0], b[1], a[1]])] == ['A1', 'A2', 'B1', 'B2']


def test_order_lines_single_column_by_height():
    ls = [Line(50, 80, 300, 20, 'tres'), Line(50, 10, 300, 20, 'uno'), Line(50, 45, 300, 20, 'dos')]
    assert [l.text for l in layout.order_lines(ls)] == ['uno', 'dos', 'tres']


def test_find_page_quad_in_photo_and_none_in_scan():
    photo = prepare.load_bgr(open(os.path.join(CORPUS, 'foto_celular.png'), 'rb').read())
    assert prepare.find_page_quad(photo) is not None
    scan = prepare.load_bgr(open(os.path.join(CORPUS, 'limpio.png'), 'rb').read())
    assert prepare.find_page_quad(scan) is None


def test_flatten_removes_light_gradient():
    g = np.tile(np.linspace(170, 250, 400, dtype=np.uint8), (300, 1))
    g[100:104, 50:350] = 20                                   # una "línea de texto"
    out = prepare.flatten(g)
    inner = out[200, 60:340]
    assert np.median(inner) > 220                               # el fondo queda claro aunque la luz cambie
    assert out[101, 200] < 80                                   # el texto sigue oscuro


def test_estimate_skew_finds_rotation():
    img = np.full((600, 800), 255, np.uint8)
    for y in range(80, 520, 40):
        cv2.putText(img, 'texto de prueba para medir la inclinacion', (60, y), cv2.FONT_HERSHEY_SIMPLEX, 0.8, 0, 2)
    h, w = img.shape
    tilted = cv2.warpAffine(img, cv2.getRotationMatrix2D((w / 2, h / 2), 3.0, 1), (w, h), borderValue=255)
    assert abs(prepare.estimate_skew(tilted) + 3.0) < 0.6


@needs_tesseract
@pytest.mark.parametrize('name,minimum', [('limpio', .97), ('dos_columnas', .97), ('tabla', .95), ('foto_celular', .95), ('foto_dificil', .93)])
def test_accuracy_on_corpus(name, minimum):
    res, acc = run(name)
    assert acc >= minimum, (name, acc)
    assert res.media and res.media[0][0] == 'pagina-001.jpg'


@needs_tesseract
@pytest.mark.parametrize('rot', [cv2.ROTATE_90_CLOCKWISE, cv2.ROTATE_180, cv2.ROTATE_90_COUNTERCLOCKWISE])
def test_rotated_page_is_straightened(rot):
    if 'osd' not in engines.installed_langs():
        pytest.skip('sin datos de orientación (osd)')
    img = cv2.rotate(cv2.imread(os.path.join(CORPUS, 'limpio.png')), rot)
    ok, buf = cv2.imencode('.png', img)
    res = asyncio.run(pipeline.recognize_image(buf.tobytes(), '.png', {}))
    ref = norm(open(os.path.join(CORPUS, 'limpio.txt')).read())
    assert 1 - cer(ref, text_of(res.html)) > .95


@needs_tesseract
def test_low_confidence_lines_are_marked():
    html_ = pipeline.layout_html([(1000, 800, [Line(10, 10, 100, 20, 'claro', 95), Line(10, 40, 100, 20, 'dudoso', 40)])])
    assert html_.count('jq-lc') == 1 and 'data-c="40"' in html_
