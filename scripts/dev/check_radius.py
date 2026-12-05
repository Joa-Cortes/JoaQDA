#!/usr/bin/env python3
"""Candado del redondeado de esquinas.

Todos los «recuadros» de JoaQDA (paneles, tarjetas, botones, campos, menús, diálogos, hojas) usan UNA sola medida:
``--radius`` (definida en joaqda-theme.css). Este script falla si algún CSS propio escribe otro valor en ``border-radius``.

Se permite, sin más:
  · ``0``                       (listas, barras de estado, uniones planas)
  · ``50%`` y ``999px``         (puntos, interruptores, píldoras)
  · valores de 1 o 2 px         (detalles de forma: marbetes, asas, barras finas)
  · cualquier valor que use ``var(--radius)`` o ``var(--r…)``
Un caso especial se marca con ``radius-ok`` en la misma línea (por ejemplo, la punta de un rotulador).

Uso:  python3 scripts/dev/check_radius.py      → sale con código 1 si hay valores sueltos
"""
import os
import re
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'joaqda', 'ui')
DECL = re.compile(r'border(?:-(?:top|bottom)-(?:left|right))?-radius\s*:\s*([^;}]+)', re.I)
PX = re.compile(r'(-?\d*\.?\d+)\s*(px|rem|em)\b')


def value_ok(value):
    v = re.sub(r'!important', '', value).strip()
    if 'var(--r' in v or 'var(--win-ctl-r' in v:   # --radius y sus alias (--r, --r-lg, --r-in, --win-ctl-r)
        return True
    if v in ('0', '50%', '999px', 'inherit', 'initial', 'unset'):
        return True
    parts = PX.findall(v)
    rest = PX.sub('', v).replace('0', '').replace('/', '').strip()
    if parts and not rest and all(u == 'px' and float(n) <= 2 for n, u in parts):
        return True
    if re.fullmatch(r'(0|50%|999px|\s)+', v):
        return True
    return False


def scan(root=ROOT):
    bad = []
    for base, _dirs, files in os.walk(root):
        for name in files:
            if not (name.startswith('joaqda-') and name.endswith('.css')):
                continue
            path = os.path.join(base, name)
            with open(path, encoding='utf-8') as fp:
                for n, line in enumerate(fp, 1):
                    if 'radius-ok' in line:
                        continue
                    for m in DECL.finditer(line):
                        if not value_ok(m.group(1)):
                            bad.append((os.path.relpath(path, root), n, m.group(0).strip()))
    return bad


if __name__ == '__main__':
    problems = scan()
    for path, n, text in problems:
        print('%s:%d  %s' % (path, n, text))
    if problems:
        print('\n%d valor(es) de border-radius fuera de la medida única. Usa var(--radius).' % len(problems))
        sys.exit(1)
    print('OK: todos los border-radius usan la medida única (--radius).')
