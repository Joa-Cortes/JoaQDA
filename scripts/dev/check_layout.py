import os, re, glob, sys, ast, tomllib, configparser, jinja2
R = sys.argv[1] if len(sys.argv) > 1 else "."
os.chdir(R)
bad = []
def chk(cond, msg):
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: bad.append(msg)

# --- pyproject
t = tomllib.load(open('pyproject.toml', 'rb'))['tool']['poetry']
chk(t['name'] == 'joaqda' and os.path.isdir('src/joaqda'), 'pyproject: nombre y packages -> src/joaqda')
for pk in t['packages']: chk(os.path.isdir(os.path.join(pk['from'], pk['include'])), f"packages {pk}")
for inc in t['include']:
    n = len(glob.glob(inc['path'], recursive=True)); chk(n > 0, f"include {inc['path']} -> {n} archivos")
for name, target in t['scripts'].items():
    mod, fn = target.split(':'); src = open('src/' + mod.replace('.', '/') + '.py', encoding='utf-8').read()
    chk(f'def {fn}(' in src, f'script {name} = {target}')
chk(os.path.isfile(t['readme']), 'readme ' + t['readme'])

# --- alembic
cp = configparser.ConfigParser(); cp.read('alembic.ini'); pkg, sub = cp['alembic']['script_location'].split(':')
chk(os.path.isfile(f'src/{pkg}/{sub}/env.py') and os.path.isdir(f'src/{pkg}/{sub}/versions') and os.path.isfile(f'src/{pkg}/{sub}/script.py.mako'), 'alembic script_location ' + cp['alembic']['script_location'])

# --- plantillas: sintaxis, extends/include y static_url
env = jinja2.Environment(loader=jinja2.FileSystemLoader('src/joaqda/ui/templates'), extensions=['jinja2.ext.i18n'])
env.install_null_translations(newstyle=True)
tp = sorted(glob.glob('src/joaqda/ui/templates/*'))
okt = 0
for f in tp:
    n = os.path.basename(f)
    if n.endswith(('.html', '.txt')):
        try: env.get_template(n); okt += 1
        except Exception as e: chk(False, f'plantilla {n}: {e}')
chk(True, f'{okt} plantillas compilan')
missing = []
for f in tp:
    s = open(f, encoding='utf-8').read()
    for m in re.finditer(r"static_url\('([^']+)'\)", s):
        if not os.path.isfile('src/joaqda/ui/static/' + m.group(1)): missing.append((os.path.basename(f), m.group(1)))
    for m in re.finditer(r"{%\s*(?:extends|include)\s+\"([^\"]+)\"", s):
        if not os.path.isfile('src/joaqda/ui/templates/' + m.group(1)): missing.append((os.path.basename(f), m.group(1)))
chk(not missing, f'static_url/extends/include existen {missing}')
# toda hoja/script de ui/static referenciada por una plantilla existe; y ninguno huérfano de joaqda-*
used = set()
for f in tp: used |= set(re.findall(r"static_url\('([^']+)'\)", open(f, encoding='utf-8').read()))
orph = [p for p in glob.glob('src/joaqda/ui/static/**/joaqda-*.*', recursive=True) if p.split('static/')[1] not in used and not p.endswith(('.svg', '.png'))]
chk(not orph, f'archivos joaqda-* sin referencia en plantillas: {orph}')
# url(...) de los CSS apuntan a archivos reales
cssbad = []
for css in glob.glob('src/joaqda/ui/static/css/*.css'):
    for m in re.finditer(r'url\(["\']?([^)"\'#?]+)', open(css, encoding='utf-8').read()):
        u = m.group(1)
        if u.startswith(('data:', 'http')): continue
        if not os.path.isfile(os.path.normpath(os.path.join(os.path.dirname(css), u))): cssbad.append((os.path.basename(css), u))
chk(not cssbad, f'url() de CSS resuelven {cssbad[:3]}')

# --- l10n
for loc in glob.glob('src/joaqda/l10n/*'):
    l = os.path.basename(loc); fs = sorted(os.listdir(loc + '/LC_MESSAGES'))
    chk(fs == ['joaqda_javascript.mo', 'joaqda_main.mo'], f'l10n/{l}: {fs}')
chk(all(os.path.isfile(f'locales/main_{os.path.basename(l)}.po') for l in glob.glob('src/joaqda/l10n/*')), 'cada .mo tiene su .po en locales/')

# --- PyInstaller spec / Inno Setup
spec = open('packaging/windows/joaqda.spec', encoding='utf-8').read()
for src, dst in re.findall(r"\('([^']+)',\s*'([^']+)'\)", spec): chk(os.path.isdir(src) and dst.startswith('joaqda/'), f'spec datas {src} -> {dst}')
for p in re.findall(r"pathex=\['([^']+)'\]", spec): chk(os.path.isdir(p), 'spec pathex ' + p)
ic = re.search(r"icon='([^']+)'", spec).group(1).replace('\\\\', '/'); chk(os.path.isfile(ic), 'spec icon ' + ic)
chk(os.path.isfile('packaging/pyinstaller_entrypoint.py'), 'entrypoint en packaging/')
iss = open('packaging/windows/windows-installer.iss', encoding='utf-8').read()
for key in ('LicenseFile', 'SetupIconFile'):
    v = re.search(key + r'=(.+)', iss).group(1).strip().replace('\\', '/'); chk(os.path.isfile(os.path.normpath('packaging/windows/' + v)), f'iss {key} -> {v}')
v = re.search(r'Source: "([^"]+)\\\*"', iss).group(1).replace('\\', '/'); print('  info iss Source (se genera al compilar):', v, '->', os.path.normpath('packaging/windows/' + v))

# --- scripts .sh / .bat / .ps1: rutas del repo que mencionan existen
txt = {}
for f in glob.glob('scripts/**/*.sh', recursive=True) + glob.glob('packaging/**/*.bat', recursive=True) + glob.glob('desktop/*.ps1') + glob.glob('desktop/*.bat'):
    txt[f] = open(f, encoding='utf-8-sig', newline='').read()
cands = ['locales', 'src/joaqda', 'packaging/pyinstaller_entrypoint.py', 'packaging/windows/joaqda.spec', 'packaging/windows/windows-installer.iss', 'locales/babel.cfg', 'src/joaqda/ui/static/favicon.ico']
for f, s in txt.items():
    for p in re.findall(r'(?:locales|packaging|src)[/\\][\w./\\-]+', s):
        p = p.replace('\\', '/').rstrip('.\\/')
        if any(c in p for c in ('%', '*', '$', 'Output')) or p.endswith(('_', '//')) or '//' in p: continue
        chk(os.path.exists(p), f'{f}: referencia {p}')
# profundidad de cd en scripts/dev y scripts/admin
for f in glob.glob('scripts/dev/*.sh'):
    s = open(f).read(); chk('cd "$(dirname "$0")/../.."' in s, f'{f}: cd a la raíz')
b = open('packaging/windows/build-windows.bat', encoding='utf-8', newline='').read(); chk('cd /d "%~dp0\\..\\.."' in b, 'build-windows.bat: cd a la raíz (2 niveles)')
chk('"%~dp0run-brave.ps1"' in open('desktop/run-brave.bat', encoding='utf-8', newline='').read(), 'run-brave.bat -> run-brave.ps1 contiguo')
ps = open('desktop/run-brave.ps1', encoding='utf-8-sig', newline='').read(); chk("joaqda.main" in ps and "'src'" in ps, 'run-brave.ps1: módulo y PYTHONPATH')
bs = open('desktop/build-store.ps1', encoding='utf-8-sig', newline='').read(); chk("joaqda.main" in bs and "packaging\\pyinstaller_entrypoint.py" in bs, 'build-store.ps1: rutas nuevas')
chk(os.path.isfile('desktop/JoaQDA.Shell/JoaQDA.Shell.csproj'), 'shell csproj intacto')
# CRLF conservado
for f in ('desktop/run-brave.bat', 'desktop/run-brave.ps1', 'desktop/build-store.ps1', 'packaging/windows/build-windows.bat'):
    d = open(f, 'rb').read(); chk(b'\r\n' in d and d.count(b'\n') == d.count(b'\r\n'), f'{f}: finales de línea CRLF')
print('\nRESULTADO:', 'TODO OK' if not bad else f'{len(bad)} FALLOS'); sys.exit(1 if bad else 0)
