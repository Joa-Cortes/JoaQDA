"""Servidor simulado (sin base de datos ni Tornado) que sirve las plantillas y estáticos REALES de joaqda/ui
con una API mínima en memoria. Lo usan las pruebas de navegador de esta carpeta (requieren: pip install playwright jinja2)."""
import json, os, sys, threading, time, mimetypes, re
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
import jinja2
from markupsafe import Markup

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'joaqda', 'ui')
env = jinja2.Environment(loader=jinja2.FileSystemLoader(ROOT + '/templates'), extensions=['jinja2.ext.i18n'], autoescape=True)
env.install_null_translations(newstyle=True)
URLS = {'index': '/', 'new_project': '/new', 'import_project': '/import', 'project': '/project/%s', 'trans.js': '/trans.js',
        'export_project_sqlite': '/project/%s/export.sqlite3', 'delete_project': '/project/%s/delete', 'account': '/account',
        'tos': '/tos', 'logout': '/logout', 'login': '/login', 'import_codebook': '/project/%s/import'}
env.globals['static_url'] = lambda p: '/static/' + p
env.globals['reverse_url'] = lambda name, *a: (URLS.get(name, '/x/' + name) % a) if '%s' in URLS.get(name, '') else URLS.get(name, '/x/' + name)

LOCK = threading.Condition()
S = {}

def reset():
    S.clear()
    S.update({
        'next_hl': 1, 'next_tag': 5, 'next_event': 1, 'events': [], 'log': [],
        'docs': {1: {'id': 1, 'name': 'Entrevista 1', 'description': '', 'text_direction': 'LEFT_TO_RIGHT'},
                 2: {'id': 2, 'name': 'Entrevista 2', 'description': '', 'text_direction': 'LEFT_TO_RIGHT'}},
        'tags': {1: {'id': 1, 'path': 'Emoción', 'description': '', 'count': 0},
                 2: {'id': 2, 'path': 'Emoción.Miedo', 'description': '', 'count': 0},
                 3: {'id': 3, 'path': 'Trabajo', 'description': '', 'count': 0},
                 4: {'id': 4, 'path': 'Familia', 'description': '', 'count': 0}},
        'hls': {}, 'memos': {}, 'extras': {'version': 0, 'data': None}, 'contents': {}, 'media': [], 'blobs': {},
    })
reset()

TEXT = ('<p>Cuando llegué a la ciudad no conocía a nadie y sentí mucho miedo por todo lo que venía.</p>'
        '<p>Mi familia me ayudó con el trabajo, pero el primer año fue muy duro para todos nosotros.</p>'
        '<p>Hoy miro atrás y entiendo que aquel esfuerzo valió la pena, aunque todavía duele recordarlo.</p>')

def event(payload, tag_changes=None):
    with LOCK:
        ev = dict(payload); ev['id'] = S['next_event']; S['next_event'] += 1
        if tag_changes: ev['tag_count_changes'] = tag_changes
        S['events'].append(ev); LOCK.notify_all()

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, code, body=b'', ctype='application/json'):
        if isinstance(body, (dict, list)): body = json.dumps(body).encode()
        elif isinstance(body, str): body = body.encode()
        self.send_response(code); self.send_header('Content-Type', ctype + ('; charset=utf-8' if 'json' in ctype or 'html' in ctype or 'javascript' in ctype else ''))
        self.send_header('Content-Length', str(len(body))); self.send_header('Cache-Control', 'no-store'); self.end_headers(); self.wfile.write(body)
    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        return json.loads(self.rfile.read(n) or b'{}') if n else {}

    def do_GET(self):
        u = urlparse(self.path); p = u.path; q = parse_qs(u.query)
        if p == '/':
            P = lambda i, n, d: type('P', (), {'id': i, 'name': n, 'description': d})()
            projs = [P(1, 'Proyecto de prueba', 'Entrevistas a estudiantes de nuevo ingreso.'), P(2, 'Cartografía social', 'Parque La Esmeralda, Teusaquillo.'), P(3, 'Estado del arte', 'Habitanza de calle.')]
            html = env.get_template('index.html').render(projects=projs, stats={i: {'docs': 2, 'highlights': 14, 'memos': 1, 'tags': 9} for i in (1, 2, 3)},
                updated={i: '2026-11-2%d 10:00' % i for i in (1, 2, 3)}, created={i: '2026-10-1%d 10:00' % i for i in (1, 2, 3)}, show_messages=False, can_import_project=True,
                multiuser=False, current_user=None, user_login='tester', base_path='', version='1.5.2', extra_footer='', tos=False, language='es', xsrf_form_html=Markup(''))
            return self.send(200, html, 'text/html')
        if p == '/reset': reset(); return self.send(200, {})
        if p == '/api/project/1/media': return self.send(200, {'media': S['media']})
        mm = re.match(r'^/project/1/media/(\d+)$', p)
        if mm and int(mm.group(1)) in S['blobs']: return self.send(200, S['blobs'][int(mm.group(1))], 'image/jpeg')
        if p == '/state': return self.send(200, {'hls': S['hls'], 'tags': S['tags'], 'log': S['log'], 'docs': S['docs'], 'memos': S['memos']})
        if p.startswith('/static/'):
            f = os.path.join(ROOT, 'static', p[8:])
            if os.path.isfile(f):
                return self.send(200, open(f, 'rb').read(), mimetypes.guess_type(f)[0] or 'application/octet-stream')
            return self.send(404, b'')
        if p == '/trans.js':
            return self.send(200, 'var lang = "es"; var catalog = {};\nwindow.gettext = function(m, a) { return m.replace(/%\\(([^)]+)\\)s/g, function(x, n) { return a[n]; }); };', 'application/javascript')
        if p.startswith('/project/'):
            sd = lambda o: Markup(json.dumps(o, sort_keys=True).replace('<', '\\x3C'))
            html = env.get_template('project.html').render(
                project=type('P', (), {'id': 1, 'name': 'Proyecto de prueba', 'description': ''})(), last_event=S['next_event'] - 1,
                documents=sd({str(k): v for k, v in S['docs'].items()}), user_login=sd('tester'),
                tags=sd({str(k): v for k, v in S['tags'].items()}), members=sd({}), can_import_codebook=False, can_delete_project=True,
                multiuser=False, current_user=None, base_path='', version='1.5.2', extra_footer='', tos=False, language=sd('es'),
                catalog=sd({}), messages=sd([]), xsrf_form_html=Markup(''))
            return self.send(200, html, 'text/html')
        m = re.match(r'^/api/project/1/(.*)$', p)
        if m:
            r = m.group(1)
            if r == 'events':
                frm = int(q.get('from', ['-1'])[0]); t0 = time.time()
                with LOCK:
                    while time.time() - t0 < 20:
                        evs = [e for e in S['events'] if e['id'] > frm]
                        if evs: return self.send(200, {'events': evs})
                        LOCK.wait(1.0)
                return self.send(200, {'events': []})
            if r == 'extras':
                return self.send(200, {'version': S['extras']['version'], 'data': S['extras']['data']})
            if r == 'coders':
                return self.send(200, {'coders': ['ana', 'beto'], 'segments': [
                    {'id': 1, 'document_id': 1, 'start_offset': 0, 'end_offset': 40, 'tags': [1], 'author': 'ana'},
                    {'id': 2, 'document_id': 1, 'start_offset': 0, 'end_offset': 40, 'tags': [1], 'author': 'beto'},
                    {'id': 3, 'document_id': 1, 'start_offset': 50, 'end_offset': 80, 'tags': [3], 'author': 'ana'}]})
            if r == 'memos': return self.send(200, {'memos': list(S['memos'].values())})
            mm = re.match(r'^document/(\d+)$', r)
            if mm: return self.send(200, {'text_direction': 'LEFT_TO_RIGHT', 'highlights': [h for h in S['hls'].values() if h['doc'] == int(mm.group(1))] and [{k: v for k, v in h.items() if k != 'doc'} for h in S['hls'].values() if h['doc'] == int(mm.group(1))]})
            mm = re.match(r'^document/(\d+)/contents$', r)
            if mm: return self.send(200, {'contents': [{'offset': 0, 'contents': S['contents'].get(int(mm.group(1)), TEXT)}]})
        return self.send(404, {'error': 'nope ' + p})

    def do_POST(self):
        p = urlparse(self.path).path
        if p == '/__ocr_doc':          # pruebas de OCR: registra un documento con páginas (HTML) e imágenes
            n = int(self.headers.get('Content-Length') or 0); raw = self.rfile.read(n)
            hl = int(self.headers.get('X-Html-Len')); html = raw[:hl].decode('utf-8'); jpg = raw[hl:]
            did = 3; S['docs'][did] = {'id': did, 'name': 'Foto de celular', 'description': '', 'text_direction': 'LEFT_TO_RIGHT'}
            S['contents'][did] = html; S['blobs'][77] = jpg
            S['media'] = [{'id': 77, 'document_id': did, 'filename': 'pagina-001.jpg', 'mimetype': 'image/jpeg'}]
            return self.send(200, {'id': did})
        b = self.body()
        S['log'].append(['POST', p, b])
        m = re.match(r'^/api/project/1/document/(\d+)/highlight/new$', p)
        if m:
            hid = S['next_hl']; S['next_hl'] += 1
            S['hls'][hid] = {'id': hid, 'doc': int(m.group(1)), 'start_offset': b['start_offset'], 'end_offset': b['end_offset'], 'tags': sorted(b.get('tags', []))}
            event({'type': 'highlight_add', 'document_id': int(m.group(1)), 'highlight_id': hid, 'start_offset': b['start_offset'], 'end_offset': b['end_offset'], 'tags': sorted(b.get('tags', []))},
                  {str(t): 1 for t in b.get('tags', [])})
            return self.send(200, {'id': hid})
        m = re.match(r'^/api/project/1/document/(\d+)/highlight/(\d+)$', p)
        if m:
            hid = int(m.group(2)); h = S['hls'].get(hid)
            if not h: return self.send(404, {'error': 'No such highlight'})
            old = set(h['tags']); h['tags'] = sorted(b.get('tags', h['tags']))
            ch = {str(t): -1 for t in old - set(h['tags'])}; ch.update({str(t): 1 for t in set(h['tags']) - old})
            event({'type': 'highlight_add', 'document_id': h['doc'], 'highlight_id': hid, 'start_offset': h['start_offset'], 'end_offset': h['end_offset'], 'tags': h['tags']}, ch)
            return self.send(200, {})
        if p == '/api/project/1/tag/new':
            tid = S['next_tag']; S['next_tag'] += 1
            S['tags'][tid] = {'id': tid, 'path': b['path'], 'description': b.get('description', ''), 'count': 0}
            event({'type': 'tag_add', 'tag_id': tid, 'tag_path': b['path'], 'description': b.get('description', '')})
            return self.send(200, {'id': tid})
        mt = re.match(r'^/api/project/1/tag/(\d+)$', p)
        if mt and int(mt.group(1)) in S['tags']:
            t = S['tags'][int(mt.group(1))]
            if 'path' in b: t['path'] = b['path']
            if 'description' in b: t['description'] = b['description']
            event({'type': 'tag_add', 'tag_id': t['id'], 'tag_path': t['path'], 'description': t['description']})
            return self.send(200, {'id': t['id']})
        if p == '/api/project/1/memos':
            mid = len(S['memos']) + 1
            S['memos'][mid] = {'id': mid, 'title': b.get('title'), 'content': b.get('content', ''), 'document_id': b.get('document_id'), 'tag_id': b.get('tag_id')}
            return self.send(200, {'id': mid})
        return self.send(404, {'error': 'nope ' + p})

    def do_PUT(self):
        p = urlparse(self.path).path; b = self.body()
        if p == '/api/project/1/extras':
            S['extras']['version'] += 1; S['extras']['data'] = b.get('data')
            return self.send(200, {'version': S['extras']['version']})
        return self.send(404, {})

    def do_DELETE(self):
        p = urlparse(self.path).path
        S['log'].append(['DELETE', p])
        m = re.match(r'^/api/project/1/document/(\d+)/highlight/(\d+)$', p)
        if m:
            hid = int(m.group(2)); h = S['hls'].pop(hid, None)
            if h: event({'type': 'highlight_delete', 'document_id': h['doc'], 'highlight_id': hid}, {str(t): -1 for t in h['tags']})
            return self.send(204)
        m = re.match(r'^/api/project/1/tag/(\d+)$', p)
        if m:
            S['tags'].pop(int(m.group(1)), None); event({'type': 'tag_delete', 'tag_id': int(m.group(1))}); return self.send(204)
        m = re.match(r'^/api/project/1/document/(\d+)$', p)
        if m:
            S['docs'].pop(int(m.group(1)), None); event({'type': 'document_delete', 'document_id': int(m.group(1))}); return self.send(204)
        return self.send(204)

    def do_PUT_dummy(self): pass

if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    ThreadingHTTPServer(('127.0.0.1', port), H).serve_forever()
