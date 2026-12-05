"""Genera, a partir de los paquetes instalados, los avisos de terceros.

Uso:  python packaging/collect_licenses.py <carpeta_server>

Escribe en <carpeta_server>:
  THIRD_PARTY_NOTICES.txt   nombre, versión, licencia y web de cada componente
  licenses/<paquete>/...    el texto de licencia que trae cada paquete

Sale con código 1 y avisa si algún paquete no trae ningún texto de licencia
(revísalo a mano antes de publicar: build-store.ps1 lo muestra como aviso).
"""
import importlib.metadata as md
import os
import re
import shutil
import sys

BUILD_ONLY = {'pip', 'setuptools', 'wheel', 'pyinstaller',
              'pyinstaller-hooks-contrib', 'altgraph', 'pefile',
              'pywin32-ctypes'}
LICENSE_FILE = re.compile(r'(^|[\\/])(licen[sc]e|copying|notice)[^\\/]*$', re.I)

HEADER = """JoaQDA - avisos de componentes de terceros
==========================================

JoaQDA es una versión modificada de Taguette (BSD-3-Clause); ver LICENSE.txt y
NOTICE.md. Este paquete incluye ademas los componentes de abajo. El texto
completo de cada licencia esta en la carpeta licenses\\.

Tambien se distribuyen, sin modificar:
  - Python (PSF License 2.0): licenses\\python\\
  - El cargador de PyInstaller (GPL-2.0-or-later con excepcion expresa que
    permite distribuir programas empaquetados bajo otra licencia).

Los componentes con licencia LGPL se entregan como archivos independientes
dentro de esta carpeta, de modo que puedes sustituirlos por otra version
compatible. Su codigo fuente esta en la pagina del proyecto indicada.

"""


def license_of(meta):
    expr = meta.get('License-Expression')
    if expr:
        return expr
    lic = (meta.get('License') or '').strip()
    if lic and '\n' not in lic and len(lic) < 80 and lic.upper() != 'UNKNOWN':
        return lic
    cls = [c.split('::')[-1].strip() for c in meta.get_all('Classifier') or []
           if c.startswith('License ::')]
    return ', '.join(cls) or 'ver licenses\\'


def homepage(meta):
    if meta.get('Home-page'):
        return meta['Home-page']
    for u in meta.get_all('Project-URL') or []:
        return u.split(',', 1)[-1].strip()
    return ''


def main(dest):
    lic_dir = os.path.join(dest, 'licenses')
    shutil.rmtree(lic_dir, ignore_errors=True)
    os.makedirs(lic_dir)
    lines, missing = [], []
    seen = set()
    for dist in sorted(md.distributions(),
                       key=lambda d: (d.metadata['Name'] or '').lower()):
        name = dist.metadata['Name']
        if not name:
            continue
        key = name.lower().replace('_', '-')
        if key in BUILD_ONLY or key in seen:
            continue
        seen.add(key)
        copied = 0
        for f in dist.files or []:
            if LICENSE_FILE.search(str(f)):
                src = dist.locate_file(f)
                if os.path.isfile(src):
                    out = os.path.join(lic_dir, '%s-%s' % (name, dist.version))
                    os.makedirs(out, exist_ok=True)
                    shutil.copy2(src, os.path.join(out, os.path.basename(str(f))))
                    copied += 1
        if not copied:
            missing.append(name)
        lines.append('%s %s\n    Licencia: %s\n    Web: %s\n' % (
            name, dist.version, license_of(dist.metadata),
            homepage(dist.metadata) or '-'))
    py_lic = os.path.join(sys.base_prefix, 'LICENSE.txt')
    if os.path.isfile(py_lic):
        os.makedirs(os.path.join(lic_dir, 'python'), exist_ok=True)
        shutil.copy2(py_lic, os.path.join(lic_dir, 'python', 'LICENSE.txt'))
    with open(os.path.join(dest, 'THIRD_PARTY_NOTICES.txt'), 'w',
              encoding='utf-8') as fp:
        fp.write(HEADER + '\n'.join(lines))
    print('%d componentes registrados en %s' % (len(lines), dest))
    if missing:
        print('SIN TEXTO DE LICENCIA: ' + ', '.join(missing), file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1]))
