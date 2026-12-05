"""OCR de punta a punta: una foto de celular pasa por el motor nuevo, el visor muestra la página con el texto encima,
se puede seleccionar y codificar sobre la imagen y alternar a «solo texto»."""
import os, sys, asyncio, urllib.request
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
sys.path.insert(0, os.path.join(ROOT, 'src'))
from joaqda.ocr import pipeline
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8765'
urllib.request.urlopen(BASE + '/reset').read()
res = asyncio.run(pipeline.recognize_image(open(os.path.join(ROOT, 'tests', 'ocr_corpus', 'foto_celular.png'), 'rb').read(), '.png', {}))
html = res.html.encode(); jpg = res.media[0][2]
req = urllib.request.Request(BASE + '/__ocr_doc', data=html + jpg, headers={'X-Html-Len': str(len(html))}, method='POST'); urllib.request.urlopen(req).read()
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 900})
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE + '/project/1'); pg.wait_for_timeout(1500)
    pg.click('#document-link-3 a.document-link-a'); pg.wait_for_timeout(1500)
    assert pg.locator('#document-contents .jq-page').count() == 1, 'página'
    box = pg.locator('#document-contents .jq-page > img').bounding_box()
    assert box['width'] > 300 and box['height'] > 300, box
    assert pg.evaluate("document.querySelector('#document-contents .jq-page > img').naturalWidth") > 300, 'imagen cargada'
    nlines = pg.locator('#document-contents .jq-ol').count(); assert nlines >= 4, nlines
    # el texto invisible está sobre la imagen: seleccionar una línea y codificarla
    ol = pg.locator('#document-contents .jq-ol').first.bounding_box(); ib = pg.locator('#document-contents .jq-page').bounding_box()
    assert ib['x'] - 2 <= ol['x'] <= ib['x'] + ib['width'] and ib['y'] - 2 <= ol['y'] <= ib['y'] + ib['height'], ('línea fuera de la página', ol, ib)
    pg.evaluate("""()=>{const s=document.querySelector('#document-contents .jq-ol');const r=document.createRange();r.selectNodeContents(s);const g=getSelection();g.removeAllRanges();g.addRange(r)}""")
    assert len(pg.evaluate("getSelection().toString()")) > 15, 'seleccion'
    # modo solo texto
    assert pg.locator('#jq-v-mode').is_visible(), 'botón de modo'
    pg.click('#jq-v-mode'); pg.wait_for_timeout(500)
    assert pg.evaluate("document.getElementById('document-contents').classList.contains('jq-textmode')")
    assert not pg.locator('#document-contents .jq-page > img').is_visible(), 'imagen oculta en modo texto'
    pos = pg.evaluate("getComputedStyle(document.querySelector('#document-contents .jq-ol')).position"); assert pos == 'static', pos
    txt = pg.evaluate("document.getElementById('document-contents').innerText")
    assert 'Cuando llegué a la ciudad' in txt, txt[:200]
    pg.click('#jq-v-mode'); pg.wait_for_timeout(500)
    assert pg.locator('#document-contents .jq-page > img').is_visible(), 'imagen de vuelta'
    pg.screenshot(path=os.environ.get('SHOT', '/tmp/ocr-page.png'))
    # sin documento con páginas, el botón no aparece
    pg.click('#document-link-1 a.document-link-a'); pg.wait_for_timeout(800)
    assert not pg.locator('#jq-v-mode').is_visible(), 'botón oculto sin páginas'
    assert not errs, errs
    b.close()
print('OK OCR de punta a punta (foto → página con texto → solo texto)')
