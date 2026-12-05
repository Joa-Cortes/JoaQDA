"""Tamaño: la interfaz mantiene su escala base, los botones grandes de la cinta miden lo mismo y no hay desborde."""
from playwright.sync_api import sync_playwright
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 768})
    pg.on('pageerror', lambda e: errs.append(str(e)))
    root = lambda: pg.evaluate("getComputedStyle(document.documentElement).fontSize")
    pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(800)
    base = root()
    pg.goto('http://127.0.0.1:8765/project/1'); pg.wait_for_timeout(1200)
    assert root() == base, (root(), base)
    for tab in ('Inicio', 'Importar', 'Codificación', 'Memos', 'Proyecto'):
        pg.click(f'.jq-rtab:has-text("{tab}")'); pg.wait_for_timeout(300)
        hs = set(pg.evaluate("[...document.querySelectorAll('.jq-rpane.active .jq-tool:not(.jq-mini)')].map(e => Math.round(e.getBoundingClientRect().height))"))
        assert len(hs) <= 1, (tab, hs)
    pg.click('.jq-rtab:has-text("Importar")'); pg.wait_for_timeout(300)
    tool = pg.evaluate("(() => { const e = document.querySelector('#jqt-imp-text'), g = document.querySelector('.jq-ribbon-body'); const a = e.getBoundingClientRect(), r = g.getBoundingClientRect(); return [a.top - r.top, r.bottom - a.bottom]; })()")
    assert min(tool) >= 4, f'el primer botón de Importar debe tener margen: {tool}'
    pg.click('#document-link-1 a.document-link-a'); pg.wait_for_timeout(800)
    for _ in range(3): pg.keyboard.press('Control+=')
    assert root() == base, 'el zoom del texto no debe cambiar la interfaz'
    assert not pg.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth"), 'desborde horizontal'
    assert not errs, errs
    print('OK tamaños'); b.close()
