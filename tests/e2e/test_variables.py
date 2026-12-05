"""Variables y análisis: editor, activación por valor, frecuencias, resumen y acuerdo (kappa)."""
import sys, os, json, time, subprocess, urllib.request
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8765'
urllib.request.urlopen(BASE + '/reset').read()
fails = []
def check(n, c, d=''):
    print(('ok   ' if c else 'FAIL ') + n + (' ' + str(d) if d and not c else '')); 
    if not c: fails.append(n)
with sync_playwright() as pw:
    b = pw.chromium.launch(); pg = b.new_page(viewport={'width': 1400, 'height': 900})
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE + '/project/1'); pg.wait_for_timeout(1200)
    pg.click('#variables-tab'); pg.wait_for_timeout(300)
    check('ribbon variables con botones', pg.locator('#ribbon-variables [id^=jqt-var-]').count() >= 8, pg.locator('#ribbon-variables [id^=var-]').count())
    # crear variable
    pg.click('#jqt-var-list-doc'); pg.wait_for_timeout(500)
    pg.get_by_role('button', name='Nuevo atributo').click(); pg.wait_for_timeout(500)
    pg.locator('.modal.show input[type=text]').last.fill('Edad')
    pg.locator('.modal.show select').last.select_option('number')
    pg.locator('.modal.show .btn-primary').last.click(); pg.wait_for_timeout(700)
    check('variable creada', 'Edad' in pg.locator('.modal.show').last.inner_text())
    pg.keyboard.press('Escape'); pg.wait_for_timeout(500)
    pg.get_by_role('button', name='Cerrar').last.click() if pg.locator('.modal.show').count() else None
    pg.wait_for_timeout(400)
    # editor de datos
    pg.click('#jqt-var-edit-doc'); pg.wait_for_timeout(700)
    inp = pg.locator('.jq-var-table tbody tr').nth(0).locator('input'); inp.fill('30'); inp.dispatch_event('change')
    pg.locator('.jq-var-table tbody tr').nth(1).locator('input').fill('50'); pg.locator('.jq-var-table tbody tr').nth(1).locator('input').dispatch_event('change')
    pg.wait_for_timeout(900)
    check('columna automática rellena', pg.locator('.jq-var-auto').nth(2).inner_text() != '…')
    pg.get_by_role('button', name='Cerrar').last.click(); pg.wait_for_timeout(600)
    st = json.loads(urllib.request.urlopen(BASE + '/api/project/1/extras').read())
    vals = st['data']['variables']['doc']['values']
    check('valores guardados', vals.get('1', {}).get('1') == '30' and vals.get('2', {}).get('1') == '50', vals)
    # activar por valor (> 40) -> solo documento 2
    pg.click('#jqt-var-activate'); pg.wait_for_timeout(600)
    sels = pg.locator('.modal.show select'); sels.nth(1).select_option('gt')
    pg.locator('.modal.show input[type=number]').fill('40'); pg.wait_for_timeout(300)
    check('vista previa 1 documento', '1 documentos' in pg.locator('.modal.show .jq-note').inner_text())
    pg.get_by_role('button', name='Activar', exact=True).click(); pg.wait_for_timeout(600)
    check('solo doc 2 activo', pg.evaluate('JQ.activeDocIds()') == [2], pg.evaluate('JQ.activeDocIds()'))
    # análisis
    pg.click('#analysis-tab'); pg.wait_for_timeout(300)
    check('ribbon análisis', pg.locator('#ribbon-analysis [id^=jqt-an-]').count() >= 9)
    pg.click('#jqt-an-reset-act'); pg.wait_for_timeout(300)
    check('reinicio activación', pg.evaluate('JQ.activeDocIds().length') == 0)
    pg.click('#jqt-an-summary'); pg.wait_for_timeout(900)
    check('resumen lista documentos', 'Entrevista 2' in pg.locator('.modal.show').last.inner_text() and 'Edad' in pg.locator('.modal.show').last.inner_text())
    pg.get_by_role('button', name='Cerrar').last.click(); pg.wait_for_timeout(500)
    pg.click('#jqt-an-kappa'); pg.wait_for_timeout(1200)
    txt = pg.locator('.modal.show').last.inner_text()
    check('kappa Emoción = 1', 'Emoción' in txt and '1' in txt, txt[:200])
    pg.screenshot(path=os.environ.get('SHOT', '/tmp/an.png'))
    # panel Memos con el mismo comportamiento que Datos y Códigos
    for t in ('Primera', 'Segunda'):
        urllib.request.urlopen(urllib.request.Request(BASE + '/api/project/1/memos', data=json.dumps({'title': t + ' idea', 'content': 'x'}).encode(), method='POST'))
    pg.reload(); pg.wait_for_timeout(1500)
    check('memos: abierto por defecto', pg.locator('#memos .jq-dock-toggle').get_attribute('aria-expanded') == 'true')
    check('memos: filtro', pg.locator('#jq-memo-search-in').count() == 1)
    check('memos: nodo raíz con contador', pg.locator('#memos-list .jq-rootrow .jq-rootcount').inner_text() == '2')
    check('memos: títulos visibles', pg.locator('#memos-list a.memo-title').first.bounding_box()['height'] > 6)
    pg.fill('#jq-memo-search-in', 'Segunda'); pg.wait_for_timeout(200)
    check('memos: filtra', pg.locator('#memos-list li.memo-item').count() == 1)
    check('glosario: pestaña Atributos y Codificación', pg.locator('#variables-tab').inner_text() == 'Atributos' and pg.locator('#tags-tab').inner_text() == 'Codificación')
    check('glosario: sin «Sistema de códigos»', 'Sistema de códigos' not in pg.locator('#tags-list').inner_text())
    pg.click('#home-tab'); pg.wait_for_timeout(200)
    vis = pg.evaluate("[...document.querySelectorAll('#ribbon-home .jq-tool')].map(e=>e.textContent.trim())")
    check('visores en Inicio', all(any(v in t for t in vis) for v in ('Visor de datos', 'Visor de códigos', 'Visor de memos', 'Visor de documento')), vis)
    check('sin «Sistema de»', not any('Sistema de' in t for t in vis), vis)
    check('sin errores JS', not errs, errs)
    b.close()
sys.exit(1 if fails else 0)
