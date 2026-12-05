"""Nuevo código (OK / Otro código), menús estándar, diario continuo y arrastre de códigos."""
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 800})
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:8765/project/1'); pg.wait_for_timeout(1200)
    # Nuevo código
    pg.evaluate("createTag()"); pg.wait_for_timeout(500)
    assert pg.is_disabled('#jq-nc-inh'), 'sin código superior, la casilla debe estar desactivada'
    pg.fill('.jq-newcode input[type=text]', 'Nuevo uno'); pg.click('text=Otro código'); pg.wait_for_timeout(600)
    assert pg.locator('.jq-newcode').count() == 1 and pg.input_value('.jq-newcode input[type=text]') == ''
    pg.fill('.jq-newcode input[type=text]', 'Familia.Hijo'); pg.wait_for_timeout(200)
    assert not pg.is_disabled('#jq-nc-inh')
    pg.click('.jq-newcode .btn-primary'); pg.wait_for_timeout(900)
    assert pg.locator('.jq-newcode.show').count() == 0
    # Menús estándar
    pg.click('.jq-rtab:has-text("Proyecto")'); pg.wait_for_timeout(300)
    for t in ('Fusionar proyectos', 'Guardar y anonimizar proyecto', 'Archivar datos'):
        pg.click(f'text={t}'); pg.wait_for_timeout(500)
        assert pg.locator('.jq-dialog .jq-dlg-ico').count() == 1, t
        pg.keyboard.press('Escape'); pg.wait_for_timeout(400)
    pg.click('.jq-rtab:has-text("Inicio")'); pg.wait_for_timeout(300)
    # Diario continuo
    pg.keyboard.press('Alt+Shift+J'); pg.wait_for_timeout(700)
    for t in ('uno', 'dos'):
        pg.fill('.jq-j-text', t); pg.wait_for_timeout(1100); pg.click('.jq-j-tail' if pg.locator('.jq-j-tail').is_visible() else '.jq-j-new'); pg.wait_for_timeout(400)
    pg.fill('.jq-j-text', 'tres'); pg.wait_for_timeout(1100)
    assert pg.locator('.jq-j-block').count() == 3, 'todas las entradas en una sola hoja'
    pg.click('.jq-j-block:first-child .jq-j-static'); pg.wait_for_timeout(500)
    assert pg.locator('.jq-j-block.is-active .jq-j-text').input_value() == 'uno'
    assert not errs, errs
    print('OK diálogos, diario continuo'); b.close()

