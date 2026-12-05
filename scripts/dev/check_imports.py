"""Importa TODOS los módulos del paquete con las dependencias de terceros ausentes sustituidas por stubs
permisivos. No ejecuta la aplicación: sirve para detectar rutas de import rotas tras mover archivos."""
import sys, os, types, importlib, importlib.abc, importlib.machinery, importlib.util, traceback, argparse

ap = argparse.ArgumentParser()
ap.add_argument('--path', action='append', default=[])        # directorios para sys.path
ap.add_argument('--package', required=True)
ap.add_argument('--pkgdir', required=True)                      # carpeta física del paquete
ap.add_argument('--files', nargs='*', default=[])               # scripts/tests a cargar por ruta
a = ap.parse_args()

class M(type):
    def __getattr__(cls, n):
        if n.startswith('__') and n.endswith('__') and n not in ('__table__', '__tablename__'): raise AttributeError(n)
        return S
    def __or__(cls, o): return S
    def __ror__(cls, o): return S
    def __getitem__(cls, k): return S
class S(metaclass=M):
    def __init__(self, *a, **k): pass
    def __getattr__(self, n):
        if n.startswith('__') and n.endswith('__') and n not in ('__table__', '__tablename__'): raise AttributeError(n)
        return S
    def __call__(self, *a, **k):
        if len(a) == 1 and callable(a[0]) and not k and not isinstance(a[0], (S, M)): return a[0]
        return S()
    def __iter__(self): return iter(())
    def __getitem__(self, k): return S()
    def __enter__(self): return self
    def __exit__(self, *e): return False
    def __bool__(self): return True
    def __or__(self, o): return self
    def __ror__(self, o): return self

class SM(types.ModuleType):
    __path__ = []
    def __getattr__(self, n):
        if n.startswith('__') and n.endswith('__'): raise AttributeError(n)
        return S

STDLIB = set(sys.stdlib_module_names)
REAL = set()
for m in ('jinja2', 'bs4', 'babel', 'chardet', 'pypdf', 'xlsxwriter', 'markupsafe', 'cffi'):
    if importlib.util.find_spec(m): REAL.add(m)
import importlib.resources as _ir
sys.modules['importlib_resources'] = _ir
REAL.add('importlib_resources')
STUBBED = set()
class F(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    def find_spec(self, name, path=None, target=None):
        top = name.split('.')[0]
        if top in STDLIB or top in REAL or top == a.package or top in ('tests', 'scripts'): return None
        STUBBED.add(top)
        return importlib.machinery.ModuleSpec(name, self, is_package=True)
    def create_module(self, spec): return SM(spec.name)
    def exec_module(self, mod): pass
for p in a.path: sys.path.insert(0, os.path.abspath(p))
sys.meta_path.append(F())

fails, ok = [], 0
mods = [a.package]
for root, dirs, files in os.walk(a.pkgdir):
    dirs[:] = [d for d in dirs if d not in ('__pycache__', 'static', 'templates', 'l10n')]
    rel = os.path.relpath(root, a.pkgdir)
    base = a.package if rel == '.' else a.package + '.' + rel.replace(os.sep, '.')
    for f in sorted(files):
        if f.endswith('.py') and f != '__init__.py': mods.append(base + '.' + f[:-3])
        if f == '__init__.py' and rel != '.': mods.append(base)
for m in mods:
    try: importlib.import_module(m); ok += 1
    except BaseException as e:
        fails.append((m, ''.join(traceback.format_exception_only(type(e), e)).strip()))
for path in a.files:
    name = 'chk_' + os.path.basename(path).replace('.', '_')
    try:
        spec = importlib.util.spec_from_file_location(name, path); mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); ok += 1
    except BaseException as e:
        fails.append((path, ''.join(traceback.format_exception_only(type(e), e)).strip()))
print(f'OK {ok} módulos/archivos; FALLOS {len(fails)}; stubs: {sorted(STUBBED)}')
for m, e in fails: print('  FALLO', m, '->', e)
sys.exit(1 if fails else 0)
