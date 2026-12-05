"""Deshacer/rehacer (Ctrl+Z / Ctrl+Y), código arrastrado al texto = solo el fragmento, mover códigos con el dedo."""
import urllib.request
from playwright.sync_api import sync_playwright
urllib.request.urlopen('http://127.0.0.1:8765/reset').read()
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1366, 'height': 768}, has_touch=True); pg = ctx.new_page()
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:8765/project/1'); pg.wait_for_timeout(1200)
    pg.click('#document-link-1 a.document-link-a'); pg.wait_for_timeout(800)
    n = lambda: pg.evaluate("Object.keys(highlights).length")
    pg.evaluate("""()=>{const w=document.createTreeWalker(document.getElementById('document-contents'),NodeFilter.SHOW_TEXT);let t,last;while(t=w.nextNode()){if(t.nodeValue.trim().length>12){last=t;break}}const r=document.createRange();r.setStart(last,2);r.setEnd(last,9);const g=getSelection();g.removeAllRanges();g.addRange(r);}""")
    pg.wait_for_timeout(300)
    rb = pg.locator('li.jq-tag-row').first.bounding_box(); tb = pg.locator('#document-contents').bounding_box()
    pg.mouse.move(rb['x'] + 30, rb['y'] + 8); pg.mouse.down(); pg.mouse.move(tb['x'] + tb['width'] / 2, tb['y'] + tb['height'] - 30, steps=10); pg.mouse.up(); pg.wait_for_timeout(1500)
    assert pg.evaluate("Object.values(highlights).map(h=>[h.start_offset,h.end_offset])") == [[2, 9]], 'solo el fragmento seleccionado'
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(1500); assert n() == 0, 'Ctrl+Z'
    pg.keyboard.press('Control+y'); pg.wait_for_timeout(1500); assert n() == 1, 'Ctrl+Y'
    # mover un código con el dedo y deshacerlo
    paths = lambda: pg.evaluate("Object.values(tags).map(t=>t.path).sort()")
    src = pg.locator('li.jq-tag-row[data-path="Trabajo"]').bounding_box(); dst = pg.locator('li.jq-tag-row[data-path="Familia"]').bounding_box()
    cdp = ctx.new_cdp_session(pg)
    touch = lambda t, pts: cdp.send('Input.dispatchTouchEvent', {'type': t, 'touchPoints': pts})
    nm = pg.locator('li.jq-tag-row[data-path="Trabajo"] .jq-tag-name').bounding_box()   # sobre el nombre (no sobre la casilla de activación)
    x0, y0 = nm['x'] + nm['width'] / 2, nm['y'] + nm['height'] / 2
    touch('touchStart', [{'x': x0, 'y': y0}]); pg.wait_for_timeout(500)
    for i in range(1, 9): touch('touchMove', [{'x': x0 + (dst['x'] + 50 - x0) * i / 8, 'y': y0 + ((dst['y'] + dst['height'] * .9) - y0) * i / 8}]); pg.wait_for_timeout(40)
    touch('touchEnd', []); pg.wait_for_timeout(2000)
    assert 'Familia.Trabajo' in paths(), paths()
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(2000)
    assert 'Trabajo' in paths() and 'Familia.Trabajo' not in paths(), paths()
    assert not errs, errs
    print('OK deshacer/rehacer, fragmento y arrastre táctil'); b.close()
