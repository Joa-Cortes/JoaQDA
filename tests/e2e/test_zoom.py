from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width':1366,'height':768})
    pg.goto('http://127.0.0.1:8765/project/1'); pg.wait_for_timeout(1200)
    pg.click('#document-link-1 a.document-link-a'); pg.wait_for_timeout(800)
    fs = lambda: pg.evaluate("[getComputedStyle(document.getElementById('document-contents')).fontSize, getComputedStyle(document.documentElement).getPropertyValue('--doc-font-scale'), getComputedStyle(document.body).fontSize, getComputedStyle(document.documentElement).fontSize]")
    print('inicial', fs(), 'has .jq-reader:', pg.evaluate("!!document.querySelector('.jq-reader')"))
    pg.mouse.move(600, 500)
    pg.keyboard.press('Control+='); pg.wait_for_timeout(150); print('Ctrl+=', fs())
    pg.keyboard.press('Control+Equal'); pg.wait_for_timeout(150); print('Ctrl+Equal', fs())
    pg.keyboard.press('Control+Shift+Equal'); pg.wait_for_timeout(150); print('Ctrl++', fs())
    pg.mouse.wheel(0, -300)  # sin ctrl
    pg.keyboard.down('Control'); pg.mouse.wheel(0, -300); pg.keyboard.up('Control'); pg.wait_for_timeout(200); print('Ctrl+rueda', fs())
    pg.keyboard.press('Control+0'); pg.wait_for_timeout(150); print('Ctrl+0', fs())
    # ¿algún estilo con !important pisa el tamaño?
    print(pg.evaluate("""() => { const el = document.getElementById('document-contents'); const out = [];
      for (const sh of document.styleSheets) { try { for (const r of sh.cssRules) { if (r.selectorText && el.matches(r.selectorText) && r.style && r.style.fontSize) out.push((sh.href||'inline').split('/').pop() + ' :: ' + r.selectorText + ' { font-size: ' + r.style.fontSize + (r.style.getPropertyPriority('font-size') ? ' !important' : '') + ' }'); } } catch(e) {} } return out; }"""))
    print(pg.evaluate("[...document.querySelectorAll('#document-contents p')].slice(0,1).map(p => getComputedStyle(p).fontSize)"))
    pg.keyboard.press('Control+='); pg.wait_for_timeout(100)
    sizes = []
    ui0 = pg.evaluate("[getComputedStyle(document.documentElement).fontSize, getComputedStyle(document.body).fontSize]")
    for k in ('Control+0', 'Control+=', 'Control+='):
        pg.keyboard.press(k); pg.wait_for_timeout(100); sizes.append(float(pg.evaluate("getComputedStyle(document.getElementById('document-contents')).fontSize")[:-2]))
    assert sizes[0] < sizes[1] < sizes[2], f'el zoom no cambia el tamaño real del texto: {sizes}'
    ui1 = pg.evaluate("[getComputedStyle(document.documentElement).fontSize, getComputedStyle(document.body).fontSize]")
    assert ui0 == ui1, f'el zoom del texto no debe mover el resto de la interfaz: {ui0} -> {ui1}'
    print('OK zoom del documento:', sizes)
    b.close()
