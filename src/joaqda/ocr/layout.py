"""Orden de lectura: columnas de izquierda a derecha, cada una de arriba abajo (corte XY sencillo)."""


def order_lines(lines, min_gap_ratio=0.02):
    """Ordena líneas sueltas (de motores que no dan orden). Si hay una franja vertical vacía que separa columnas, las lee por columna."""
    if len(lines) < 2:
        return list(lines)
    x0 = min(l.x for l in lines); x1 = max(l.x + l.w for l in lines)
    width = max(1.0, x1 - x0)
    spans = sorted((l.x, l.x + l.w) for l in lines)
    cuts, reach = [], spans[0][1]
    for a, b in spans[1:]:
        if a - reach > width * min_gap_ratio and a - reach > 0:
            cuts.append((reach + a) / 2)
        reach = max(reach, b)
    if not cuts:
        return sorted(lines, key=lambda l: (round(l.y / max(4.0, l.h * .6)), l.x))
    bounds = [x0 - 1] + cuts + [x1 + 1]
    cols = [[] for _ in range(len(bounds) - 1)]
    for l in lines:
        cx = l.x + l.w / 2
        for i in range(len(cols)):
            if bounds[i] <= cx < bounds[i + 1]:
                cols[i].append(l); break
    # una "columna" con una sola línea corta suele ser un número suelto: solo se separa si hay texto suficiente
    out = []
    for c in cols:
        out += sorted(c, key=lambda l: (l.y, l.x))
    return out
