import json
from playwright.sync_api import sync_playwright
def st(pg): return json.loads(pg.evaluate("fetch('/state').then(r=>r.text())"))
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width':1366,'height':768}); errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:8765/project/1'); pg.wait_for_timeout(1000); pg.click('#document-link-1 a.document-link-a'); pg.wait_for_timeout(700)
    def sel(t):
        pg.evaluate("""(t)=>{const w=document.createTreeWalker(document.getElementById('document-contents'),NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode())){const i=n.textContent.indexOf(t);if(i>=0){const r=document.createRange();r.setStart(n,i);r.setEnd(n,i+t.length);const s=getSelection();s.removeAllRanges();s.addRange(r);return}}}""", t); pg.wait_for_timeout(150)
    sel('mucho miedo'); n0=len(st(pg)['log']); pg.keyboard.press('1'); pg.wait_for_timeout(600)
    print('sin recientes, tecla 1 ->', st(pg)['log'][n0:])
    pg.click('#tags-list li[data-tag-id="3"] a.jq-tag-name'); pg.wait_for_timeout(800)      # Trabajo pasa a ser reciente n.º 1
    sel('esfuerzo valió'); n0=len(st(pg)['log']); pg.keyboard.press('1'); pg.wait_for_timeout(800)
    posts = [(l[1].split('/1/')[-1], l[2]) for l in st(pg)['log'][n0:]]; print('tecla 1 ->', posts)
    assert len(posts) == 1 and posts[0][1]['tags'] == [3]
    pg.mouse.click(700,600); pg.keyboard.press('1'); pg.wait_for_timeout(300)
    print('sin fragmento, tecla 1 no hace nada:', len(st(pg)['log']) == n0 + 1)
    sel('miro atrás'); pg.click('.jq-menu-item', button='right') if False else None
    r = pg.evaluate("(()=>{const r=getSelection().getRangeAt(0).getClientRects()[0];return [r.x+r.width/2,r.y+r.height/2]})()")
    pg.mouse.click(r[0], r[1], button='right'); pg.wait_for_timeout(250)
    print('menú Recientes:', pg.evaluate("[...document.querySelectorAll('.jq-menu-item')].map(e=>e.textContent).filter(t=>/^\\d ·/.test(t))"))
    assert not errs, errs
    print('OK teclas 1-9')
    b.close()
