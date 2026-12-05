import json
from playwright.sync_api import sync_playwright
errs=[]
def st(pg): return json.loads(pg.evaluate("fetch('/state').then(r=>r.text())"))
def posts(pg, since=0): return [(l[0], l[1].split('/1/')[-1], l[2] if len(l)>2 else '') for l in st(pg)['log'][since:]]
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width':1400,'height':900})
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto('http://127.0.0.1:8765/project/1'); pg.wait_for_timeout(1200)
    pg.click('#document-link-1 a.document-link-a'); pg.wait_for_timeout(800)
    def select_text(needle):
        pg.evaluate("""(needle)=>{const root=document.getElementById('document-contents');const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;
        while((n=w.nextNode())){const i=n.textContent.indexOf(needle);if(i>=0){const r=document.createRange();r.setStart(n,i);r.setEnd(n,i+needle.length);const s=getSelection();s.removeAllRanges();s.addRange(r);return;}}throw new Error('x')}""", needle)
        pg.wait_for_timeout(200)
    def srect():
        return pg.evaluate("(()=>{const r=getSelection().getRangeAt(0).getClientRects()[0];return {x:r.x,y:r.y,w:r.width,h:r.height}})()")
    def center(sel):
        r=pg.locator(sel).first.bounding_box(); return r['x']+r['width']/2, r['y']+r['height']/2

    # (c) arrastrar texto seleccionado -> código "Familia" (id 4)
    select_text('esfuerzo valió')
    r=srect(); n0=len(st(pg)['log'])
    pg.mouse.move(r['x']+r['w']/2, r['y']+r['h']/2); pg.mouse.down()
    tx,ty=center('#tags-list li[data-tag-id="4"]')
    pg.mouse.move(tx-40, ty, steps=12); pg.wait_for_timeout(100)
    print('drop-row marked:', pg.evaluate("!!document.querySelector('.jq-drop-code')"))
    pg.mouse.up(); pg.wait_for_timeout(900)
    r1 = posts(pg,n0); print('c) text->code:', r1); assert len(r1)==1 and r1[0][1]=='highlight/new' and r1[0][2]['tags']==[4]

    # (d) arrastrar código "Trabajo" (3) -> sobre el texto seleccionado (misma selección restaurada)
    n0=len(st(pg)['log']); r=srect()
    sx,sy=center('#tags-list li[data-tag-id="3"]')
    pg.mouse.move(sx,sy); pg.mouse.down(); pg.mouse.move(r['x']+r['w']/2, r['y']+r['h']/2, steps=15); pg.wait_for_timeout(100); pg.mouse.up(); pg.wait_for_timeout(900)
    r2 = posts(pg,n0); print('d) code->fragment:', r2); assert len(r2)==1 and r2[0][2]['tags']==[4,3]

    # (d2) arrastrar código "Emoción" (1) sobre un segmento ya codificado, sin selección
    pg.mouse.click(700, 700); pg.wait_for_timeout(300)
    print('pending cleared by click in doc:', pg.evaluate("!document.body.classList.contains('jq-has-sel')"))
    n0=len(st(pg)['log'])
    hx,hy=center('a.highlight-1')
    sx,sy=center('#tags-list li[data-tag-id="1"]')
    pg.mouse.move(sx,sy); pg.mouse.down(); pg.mouse.move(hx,hy,steps=15); pg.wait_for_timeout(100)
    print('highlight marked:', pg.evaluate("!!document.querySelector('.highlight.jq-drop')"))
    pg.mouse.up(); pg.wait_for_timeout(900)
    r3 = posts(pg,n0); print('d2) code->segment:', r3); assert len(r3)==1 and set(r3[0][2]['tags'])=={1,3,4}

    # clic en código SIN selección = ver segmentos (comportamiento original, no codifica)
    n0=len(st(pg)['log']); pg.click('#tags-list li[data-tag-id="3"] a.jq-tag-name'); pg.wait_for_timeout(500)
    print('no selection click -> posts:', posts(pg,n0), 'url', pg.url.split('/')[-1])
    pg.goto('http://127.0.0.1:8765/project/1'); pg.wait_for_timeout(1000)
    pg.click('#document-link-1 a.document-link-a'); pg.wait_for_timeout(800)

    # Alt+clic con selección = no codifica
    select_text('miro atrás'); n0=len(st(pg)['log'])
    pg.click('#tags-list li[data-tag-id="3"] a.jq-tag-name', modifiers=['Alt']); pg.wait_for_timeout(500)
    assert posts(pg,n0)==[], 'Alt+clic no debe codificar'; print('alt+click posts:', posts(pg,n0))
    # Esc suelta
    pg.goto('http://127.0.0.1:8765/project/1'); pg.wait_for_timeout(1000); pg.click('#document-link-1 a.document-link-a'); pg.wait_for_timeout(800)
    select_text('miro atrás'); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    print('esc clears pending:', pg.evaluate("!document.body.classList.contains('jq-has-sel')"))

    # menús de paneles
    def menu():
        return pg.evaluate("[...document.querySelectorAll('.jq-menu .jq-menu-item, .jq-menu .jq-menu-head')].map(e=>(e.className.includes('head')?'# ':'')+e.textContent)")
    pg.click('#document-link-2', button='right'); pg.wait_for_timeout(250); print('doc menu:', menu()); pg.screenshot(path='/tmp/joaqda-e2e-m_doc.png'); pg.keyboard.press('Escape')
    pg.click('#tags-list li[data-tag-id="2"]', button='right'); pg.wait_for_timeout(250); print('tag menu:', menu()); pg.screenshot(path='/tmp/joaqda-e2e-m_tag.png'); pg.keyboard.press('Escape')
    # menú segmento
    pg.mouse.click(5,5); 
    pg.click('a.highlight-1', button='right'); pg.wait_for_timeout(250); print('segment menu:', menu()); pg.keyboard.press('Escape')
    # editar código desde menú
    pg.click('#tags-list li[data-tag-id="3"]', button='right'); pg.wait_for_timeout(200)
    pg.click('.jq-menu-item:has-text("Renombrar")'); pg.wait_for_timeout(600)
    print('edit modal visible:', pg.evaluate("document.getElementById('tag-add-modal').classList.contains('show')"), pg.evaluate("document.getElementById('tag-add-path').value"))
    bad = [e for e in errs if '404' not in e and 'tag highlights' not in e]; assert not bad, bad
    print('OK gestos de codificación y menús')
    b.close()
