"""Mide la exactitud del OCR contra el banco de pruebas (tests/ocr_corpus). Salida: exactitud de caracteres (1 - CER) por caso.
Uso: python3 scripts/dev/eval_ocr.py [--engine actual|nuevo]"""
import os, re, sys, asyncio, time, html
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..')
sys.path.insert(0, os.path.join(ROOT, 'src'))
CORPUS = os.path.join(ROOT, 'tests', 'ocr_corpus')
def norm(s): return re.sub(r'\s+', ' ', s).strip()
def cer(ref, hyp):
    a, b = ref, hyp; prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1): cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1] / max(1, len(a))
def html_text(h):
    h = re.sub(r'<(br|/p|/div)[^>]*>', ' ', h); return norm(html.unescape(re.sub(r'<[^>]+>', ' ', h)))
async def run(engine, path):
    body = open(path, 'rb').read()
    if engine == 'actual':
        from joaqda.exchange import ocr
        r = await ocr.layout_image(body, '.png', {}); return html_text(r[0]) if r else ''
    from joaqda.ocr import pipeline
    r = await pipeline.recognize_image(body, '.png', {}); return html_text(r.html)
def main():
    engine = sys.argv[sys.argv.index('--engine') + 1] if '--engine' in sys.argv else 'actual'
    names = sorted(n[:-4] for n in os.listdir(CORPUS) if n.endswith('.png')); tot = []
    print('%-14s %8s %8s' % ('caso', 'exactitud', 'segundos'))
    for n in names:
        ref = norm(open(os.path.join(CORPUS, n + '.txt')).read()); t = time.time()
        try: hyp = norm(asyncio.run(run(engine, os.path.join(CORPUS, n + '.png'))))
        except Exception as e: hyp = ''; print('  error', n, type(e).__name__, e)
        acc = max(0.0, 1 - cer(ref, hyp)); tot.append(acc)
        print('%-14s %8.1f%% %8.1f' % (n, acc * 100, time.time() - t))
    print('%-14s %8.1f%%' % ('PROMEDIO', sum(tot) / len(tot) * 100))
main()
