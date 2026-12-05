#!/usr/bin/env python3
"""Genera src/joaqda/ui/static/css/joaqda-icons.css.

Juego de iconos propio de JoaQDA: cuadrícula de 24 px, formas SÓLIDAS con detalles
recortados en negativo (nada de trazo de contorno). Cada forma lleva un contorno
redondeado de 1.2 que suaviza esquinas; los detalles internos son cortes de 1.6.
Se aplican por máscara CSS sobre las clases ``fa-*`` que ya usa la interfaz, de modo
que el marcado y el JS no cambian, el color sale de ``currentColor`` (modo claro y
oscuro incluidos) y cualquier icono sin dibujo propio sigue usando Font Awesome.

Para añadir o cambiar un icono: edita ICONS y ejecuta
    python3 scripts/build_icons.py
"""
import os
import urllib.parse

def ln(d, w=2.2):
    return "<path d='%s' fill='none' stroke-width='%s'/>" % (d, w)


def circ(x, y, r):
    return "<circle cx='%s' cy='%s' r='%s'/>" % (x, y, r)


def rect(x, y, w, h, r=1.5):
    return "<rect x='%s' y='%s' width='%s' height='%s' rx='%s'/>" % (x, y, w, h, r)


def cut_fill(d, grow=0.0):
    return "<path d='%s' fill='#000' stroke-width='%s'/>" % (d, grow)


def cut_rect(x, y, w, h, r=1.5, grow=0.0):
    return "<rect x='%s' y='%s' width='%s' height='%s' rx='%s' fill='#000' stroke-width='%s'/>" % (x, y, w, h, r, grow)


def cut_circ(x, y, r, grow=0.0):
    return "<circle cx='%s' cy='%s' r='%s' fill='#000' stroke-width='%s'/>" % (x, y, r, grow)


def dots(*pts, w=2.0):
    return "<path d='%s' stroke-width='%s'/>" % (" ".join("M%s %sh.01" % p for p in pts), w)


PAGE = "M7 3.5h7l5 5V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2z"
FOLD = "M14 3v5.5h5.5"
TAGB = "M3.5 5.4A1.9 1.9 0 0 1 5.4 3.5h5.5c.5 0 1 .2 1.4.6l8 8a1.9 1.9 0 0 1 0 2.7l-5.5 5.5a1.9 1.9 0 0 1-2.7 0l-8-8a2 2 0 0 1-.6-1.4z"
FOLDER = "M3.5 7A2.5 2.5 0 0 1 6 4.5h3.3c.5 0 1 .2 1.3.6L12 6.5h6A2.5 2.5 0 0 1 20.5 9v8.5A2.5 2.5 0 0 1 18 20H6a2.5 2.5 0 0 1-2.5-2.5z"
FOLDER_CUT = "M2.5 10h19"
HEAD = lambda cx, cy, r: circ(cx, cy, r)

ICONS = {
    "file": ([PAGE], [FOLD], []),
    "file-alt": ([PAGE], [FOLD, "M9 13h6 M9 16.8h4"], []),
    "file-medical": ([PAGE], [FOLD, "M12 11.8v5.4 M9.3 14.5h5.4"], []),
    "file-csv": ([PAGE], [FOLD, "M9 13h6 M9 17h6 M12 11.8v6.4"], []),
    "file-excel": ([PAGE], [FOLD, "M9.7 12.7l4.6 4.6 M14.3 12.7l-4.6 4.6"], []),
    "file-import": ([PAGE], [FOLD, "M12 11.5v5.5 M9.6 14.8L12 17.2l2.4-2.4"], []),
    "file-export": ([PAGE], [FOLD, "M12 17v-5.5 M9.6 13.7L12 11.3l2.4 2.4"], []),
    "sticky-note": (["M6.5 3.5h11A2 2 0 0 1 19.5 5.5V14L13.5 20.5H6.5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2z"],
                    ["M19.8 14h-4.6a1.7 1.7 0 0 0-1.7 1.7v5", "M8.6 8.5h6.8 M8.6 12h3.4"], []),
    "folder": ([FOLDER], [FOLDER_CUT], []),
    "folder-plus": ([FOLDER], [FOLDER_CUT, "M12 12.6v4.6 M9.7 14.9h4.6"], []),
    "folder-open": (["M3.5 6.5A2 2 0 0 1 5.5 4.5h3.8c.5 0 .9.2 1.2.5L12 6.5h5a2 2 0 0 1 2 2V10H3.5z",
                     "M5.4 11.8H21a1 1 0 0 1 .97 1.25l-1.5 5.2A2 2 0 0 1 18.6 19.7H5.4a2 2 0 0 1-1.9-2.6z"],
                    ["M2.5 11.1h19.5"], []),
    "archive": ([rect(3.5, 4, 17, 4.6, 1.6), "M5 10.6h14V18a2.2 2.2 0 0 1-2.2 2.2H7.2A2.2 2.2 0 0 1 5 18z"],
                ["M10 14.2h4"], []),
    "book": (["M7 3.5h10.5a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H7a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2z"],
             ["M9.4 3v18", "M12.4 8h4 M12.4 11.4h2.6"], []),
    "book-open": (["M11.2 7C9.8 5.5 7.6 4.5 4 4.3v13c3.6.1 5.8 1.1 7.2 2.7z",
                   "M12.8 7C14.2 5.5 16.4 4.5 20 4.3v13c-3.6.1-5.8 1.1-7.2 2.7z"], [], []),
    "book-reader": ([circ(12, 4.9, 2.4),
                     "M11.2 11.3C9.8 10.1 7.6 9.4 4 9.2v8.6c3.6.1 5.8.8 7.2 2.2z",
                     "M12.8 11.3c1.4-1.2 3.6-1.9 7.2-2.1v8.6c-3.6.1-5.8.8-7.2 2.2z"], [], []),
    "bookmark": (["M7 3.5h10a1.5 1.5 0 0 1 1.5 1.5v16L12 16.7 5.5 21V5A1.5 1.5 0 0 1 7 3.5z"],
                 ["M9.6 7.6h4.8"], []),
    "table": ([rect(3.5, 4.5, 17, 15, 2.8)], ["M3 9.6h18 M3 14.6h18 M9.6 9.6v10.4"], []),
    "image": ([rect(3.5, 4.5, 17, 15, 3)], ["M3.6 17.4l5-5 3.8 3.8 2.6-2.6 5.6 5.6", cut_circ(8.6, 9.2, 1.7)], []),
    "headphones": (["M4 14.5V12a8 8 0 0 1 16 0v2.5h-2.2V12a5.8 5.8 0 0 0-11.6 0v2.5z",
                    rect(3.5, 13.2, 5, 7.6, 2), rect(15.5, 13.2, 5, 7.6, 2)], [], []),
    "film": ([rect(3.5, 3.5, 17, 17, 2.8)],
             [dots((6.7, 7), (6.7, 12), (6.7, 17), (17.3, 7), (17.3, 12), (17.3, 17), w=1.8),
              cut_rect(9.4, 7, 5.2, 10, 1)], []),
    "closed-captioning": ([rect(3, 5.5, 18, 13, 3)],
                          ["M10.6 10.3a2.3 2.3 0 1 0 0 3.4 M17 10.3a2.3 2.3 0 1 0 0 3.4"], []),
    "play-circle": ([circ(12, 12, 9.4)], [cut_fill("M10.2 8.8v6.4l5.2-3.2z", 1)], []),
    "globe": ([circ(12, 12, 9.4)],
              ["M2 12h20", "M12 2c3 2.8 4 6 4 10s-1 7.2-4 10c-3-2.8-4-6-4-10s1-7.2 4-10z"], []),
    "link": ([ln("M9.5 14.5l5-5", 2.4), "<g transform='rotate(-45 12 12)'>" + rect(1.4, 8.6, 11, 6.8, 3.4) + rect(11.6, 8.6, 11, 6.8, 3.4) + "</g>"],
             ["<g transform='rotate(-45 12 12)'><path d='M5.6 12h2.8 M15.6 12h2.8' stroke-width='2.2'/></g>"], []),
    "external-link-alt": ([rect(3.5, 6.5, 14, 14, 3)],
                          [cut_fill("M13 2.8h8.2v8.2L18.4 8.2 11.9 14.7 9.3 12.1 15.8 5.6z", 2.6)],
                          ["<path d='M13.6 3.6h6.8v6.8L18 8l-5.6 5.6-1.9-1.9L16.1 6.1z' stroke-width='.8'/>"]),
    "cloud": (["M7 19.5a4.8 4.8 0 0 1-.9-9.5A6.2 6.2 0 0 1 17.9 9 5.2 5.2 0 0 1 17.5 19.5z"],
              ["M8.2 15.6a3 3 0 0 1 2-2.1"], []),
    "highlighter": (["M14.2 3.8a1.6 1.6 0 0 1 2.2 0l4 4a1.6 1.6 0 0 1 0 2.2L11.6 18.8 5.2 12.4z",
                     "M4.7 13.6l5.8 5.8-3.9.9a.9.9 0 0 1-.9-.2l-1.3-1.3a.9.9 0 0 1-.2-.9z", ln("M13.5 21.4H21", 2)],
                    ["M5.2 12.9l6 6"], []),
    "tag": ([TAGB], [cut_circ(8.1, 8.1, 1.7)], []),
    "tags": (["M3.5 6.4A1.9 1.9 0 0 1 5.4 4.5h4.3c.5 0 1 .2 1.4.6l6.4 6.4a1.9 1.9 0 0 1 0 2.7l-4.3 4.3a1.9 1.9 0 0 1-2.7 0L3.9 12.1a2 2 0 0 1-.4-1.3z",
              ln("M13.6 4.5l.1 0 6.8 6.8a1.9 1.9 0 0 1 0 2.7L16.8 17.7", 2)],
             [cut_circ(7.6, 8.7, 1.6)], []),
    "star": (["M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"],
             [], []),
    "lightbulb": (["M12 2.8a6.4 6.4 0 0 0-3.7 11.6c.5.4.8 1 .8 1.6v.7h5.8V16c0-.6.3-1.2.8-1.6A6.4 6.4 0 0 0 12 2.8z",
                   rect(9.1, 18.2, 5.8, 1.9, 0.95), rect(10.3, 21, 3.4, 1, .5)],
                  ["M9.6 9.4l2.4 2.6 2.4-2.6 M12 12v4"], []),
    "layer-group": (["M12 3l9.2 4.8-9.2 4.8L2.8 7.8z", ln("M3.2 11.9L12 16.5l8.8-4.6", 2.2), ln("M3.2 16l8.8 4.6 8.8-4.6", 2.2)],
                    [], []),
    "code-branch": ([circ(7, 5.6, 2.7), circ(7, 18.4, 2.7), circ(17, 8.2, 2.7), ln("M7 8v8", 2), ln("M17 10.8c0 3-4 3.6-8.2 6.2", 2)],
                    [dots((7, 5.6), (7, 18.4), (17, 8.2), w=1.6)], []),
    "project-diagram": ([rect(3.5, 3.5, 6.5, 5.6, 1.6), rect(14, 3.5, 6.5, 5.6, 1.6), rect(8.8, 14.9, 6.5, 5.6, 1.6),
                         ln("M6.7 9.4v2.5h10.6V9.4 M12 11.9v3", 1.9)], [], []),
    "chart-bar": ([rect(4.2, 11, 3.9, 9.5, 1.3), rect(10, 3.5, 3.9, 17, 1.3), rect(15.8, 14.5, 3.9, 6, 1.3)], [], []),
    "poll-h": ([rect(4, 4.2, 10.5, 4, 2), rect(4, 10, 16, 4, 2), rect(4, 15.8, 6.5, 4, 2)], [], []),
    "keyboard": ([rect(2.5, 5.5, 19, 13, 3)],
                 [dots((6.9, 9.7), (10.3, 9.7), (13.7, 9.7), (17.1, 9.7), w=1.8), "M7.8 14.3h8.4"], []),
    "quote-right": (["M4 8a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v4.2c0 2.9-1.8 4.8-4.8 5.3L5.7 15.7c1.4-.4 2.2-1.1 2.3-2.1H6a2 2 0 0 1-2-2z",
                     "M13 8a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v4.2c0 2.9-1.8 4.8-4.8 5.3l-.5-1.8c1.4-.4 2.2-1.1 2.3-2.1H15a2 2 0 0 1-2-2z"],
                    [], []),
    "comment-dots": (["M6 3.8h12a2.7 2.7 0 0 1 2.7 2.7v8a2.7 2.7 0 0 1-2.7 2.7h-6.1L7 21v-3.8H6a2.7 2.7 0 0 1-2.7-2.7v-8A2.7 2.7 0 0 1 6 3.8z"],
                     [dots((8.3, 10.5), (12, 10.5), (15.7, 10.5), w=2)], []),
    "smile": ([circ(12, 12, 9.4)], [dots((9, 9.6), (15, 9.6), w=2.2), "M8.2 14a4.2 4.2 0 0 0 7.6 0"], []),
    "hashtag": ([ln("M5 9h15 M4 15h15 M10.2 4L8.4 20 M16.2 4l-1.8 16", 2.2)], [], []),
    "paragraph": (["M9.5 3.5h9.1v17h-2.4V5.9h-1.6v14.6h-2.4v-8H9.5a4.5 4.5 0 0 1 0-9z"], [], []),
    "heading": ([ln("M6 4.5v15 M18 4.5v15 M6 12h12", 2.6)], [], []),
    "align-left": ([rect(4, 4.8, 16, 2.3, 1.15), rect(4, 9.4, 10, 2.3, 1.15), rect(4, 14, 16, 2.3, 1.15), rect(4, 18.6, 10, 2.3, 1.15)], [], []),
    "align-right": ([rect(4, 4.8, 16, 2.3, 1.15), rect(10, 9.4, 10, 2.3, 1.15), rect(4, 14, 16, 2.3, 1.15), rect(10, 18.6, 10, 2.3, 1.15)], [], []),
    "stream": ([rect(4, 4.8, 14, 2.5, 1.25), rect(7, 10.8, 14, 2.5, 1.25), rect(4, 16.8, 14, 2.5, 1.25)], [], []),
    "list": ([circ(5, 6, 1.5), circ(5, 12, 1.5), circ(5, 18, 1.5), rect(9, 4.9, 11, 2.2, 1.1), rect(9, 10.9, 11, 2.2, 1.1), rect(9, 16.9, 11, 2.2, 1.1)], [], []),
    "user": ([circ(12, 7.7, 3.9), "M5 20.4a7 7 0 0 1 14 0v.2a.9.9 0 0 1-.9.9H5.9a.9.9 0 0 1-.9-.9z"], [], []),
    "user-secret": (["M7.4 9.6L8.9 4.4h6.2l1.5 5.2z", rect(3.5, 9.4, 17, 2.4, 1.2),
                     "M7.8 13.4h8.4v1.4a4.2 4.2 0 0 1-8.4 0z"], [dots((9.9, 15.3), (14.1, 15.3), w=1.8)], []),
    "users": ([circ(16.6, 8.2, 2.9), "M13.2 14.4a5.4 5.4 0 0 1 8.3 5.4v.2a.9.9 0 0 1-.9.9h-4.2"],
              [cut_circ(8.6, 7.7, 3.9, 2.2), cut_fill("M1.6 20.4a7 7 0 0 1 14 0v.2a.9.9 0 0 1-.9.9H2.5a.9.9 0 0 1-.9-.9z", 2.2)],
              [circ(8.6, 7.7, 3.9), "M1.6 20.4a7 7 0 0 1 14 0v.2a.9.9 0 0 1-.9.9H2.5a.9.9 0 0 1-.9-.9z"]),
    "user-friends": ([circ(17.2, 10.6, 2.6), "M14.4 16.2a4.7 4.7 0 0 1 7.1 4v.1a.9.9 0 0 1-.9.9h-3.6"],
                     [cut_circ(8.4, 7.4, 3.9, 2.2), cut_fill("M1.4 20.2a7 7 0 0 1 14 0v.2a.9.9 0 0 1-.9.9H2.3a.9.9 0 0 1-.9-.9z", 2.2)],
                     [circ(8.4, 7.4, 3.9), "M1.4 20.2a7 7 0 0 1 14 0v.2a.9.9 0 0 1-.9.9H2.3a.9.9 0 0 1-.9-.9z"]),
    "plus": ([ln("M12 4.8v14.4 M4.8 12h14.4", 2.8)], [], []),
    "check": ([ln("M5 12.5l4.6 4.6L19 7.6", 2.9)], [], []),
    "check-double": ([ln("M2.8 12.8l4.4 4.4 8.6-9.6 M11.6 15.2l2 2 7.8-9", 2.7)], [], []),
    "check-square": ([rect(3.5, 3.5, 17, 17, 3.6)], ["M8 12.3l2.8 2.8 5.3-5.6"], []),
    "square": ([rect(3.5, 3.5, 17, 17, 3.6)], [cut_rect(6.6, 6.6, 10.8, 10.8, 1.2)], []),
    "search": ([circ(10.5, 10.5, 7.2), ln("M16 16l4.5 4.5", 3)], ["M7.4 10.2a3.2 3.2 0 0 1 2.4-2.6"], []),
    "trash-alt": ([rect(3.5, 5.2, 17, 2.4, 1.2), "M9 5V4.2A1.2 1.2 0 0 1 10.2 3h3.6A1.2 1.2 0 0 1 15 4.2V5z",
                   "M5.8 9.6h12.4l-.9 9.8A2 2 0 0 1 15.3 21.2H8.7a2 2 0 0 1-2-1.8z"],
                  ["M10 12.4v5 M14 12.4v5"], []),
    "pen": (["M3.6 20.4l1-4.5L16 4.5a2.3 2.3 0 0 1 3.2 0l.3.3a2.3 2.3 0 0 1 0 3.2L8.1 19.4z"],
            ["M14 6.5l3.6 3.6", "M4.9 15.9l3.3 3.3"], []),
    "eraser": (["M4.4 13.4l7.5-7.5a2.2 2.2 0 0 1 3.1 0l4.1 4.1a2.2 2.2 0 0 1 0 3.1l-5 5H8.4z", ln("M11.5 21H21", 2)],
               ["M9.2 9.2l6.4 6.4"], []),
    "broom": ([ln("M20.2 3.8l-7.4 7.4", 2.2), "M8.8 10.4l4.9 4.9-2.4 4.7H4.8A1.2 1.2 0 0 1 3.7 18.6z"],
              ["M7 15.6l2.2 2.2"], []),
    "save": (["M5 3.5h11l4.5 4.5v11.5A1.5 1.5 0 0 1 19 21H5a1.5 1.5 0 0 1-1.5-1.5v-14A2 2 0 0 1 5 3.5z"],
             [cut_rect(8, 2.6, 7.2, 5.6, 1), "M7.8 14.4h8.4 M7.8 17.6h5"], [rect(12.4, 3.9, 1.9, 3, .5)]),
    "download": (["M10.4 3.5h3.2v7.6h3.3L12 16.7 7.1 11.1h3.3z",
                  "M4 15.6v2.9A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5v-2.9h-2.2v2.2H6.2v-2.2z"], [], []),
    "paste": ([rect(4.5, 4.5, 15, 17, 2.8)],
              [cut_rect(8.3, 2.3, 7.4, 4.4, 1.6, 1.4), "M8.6 12.2h6.8 M8.6 15.8h4.4"], [rect(8.7, 2.7, 6.6, 3.6, 1.3)]),
    "copy": ([rect(3.5, 3, 12.5, 14, 2.4)],
             [cut_rect(8.5, 7.2, 12, 14, 2.4, 2.4)], [rect(8.6, 7.4, 11.8, 13.6, 2.2)]),
    "undo": ([ln("M8 8h6.6a4.7 4.7 0 0 1 0 9.4H9", 2.6), "M9.4 3.6L3.6 8l5.8 4.4z"], [], []),
    "redo": ([ln("M16 8H9.4a4.7 4.7 0 0 0 0 9.4H15", 2.6), "M14.6 3.6L20.4 8l-5.8 4.4z"], [], []),
    "random": ([ln("M3.5 7H7c3 0 4 10 8 10h2.5 M3.5 17H7c1 0 2-.7 3-2 M13 8.8c1-1.2 1.9-1.8 3.5-1.8H17.5", 2),
                "M16.8 3.6L21 7l-4.2 3.4z", "M16.8 13.6L21 17l-4.2 3.4z"], [], []),
    "sort": (["M12 3.4l5 6.1H7z", "M12 20.6l-5-6.1h10z"], [], []),
    "question": ([circ(12, 12, 9.4)], ["M9.3 9.7a2.8 2.8 0 1 1 4 2.5c-.9.5-1.3 1-1.3 1.9", "<path d='M12 17h.01' stroke-width='2.4'/>"], []),
    "ellipsis-h": ([circ(5.5, 12, 1.9), circ(12, 12, 1.9), circ(18.5, 12, 1.9)], [], []),
    "filter": (["M3.6 4.6h16.8L14 12.4v6.2l-4 1.8v-8z"], [], []),
    "times": ([ln("M6 6l12 12 M18 6L6 18", 2.9)], [], []),
    "i-cursor": ([ln("M9 4h6 M12 4v16 M9 20h6", 2.4)], [], []),
    "palette": (["M12 2.8a9.2 9.2 0 1 0 0 18.4c1.4 0 2.1-.9 2.1-1.9 0-1-.7-1.5-.7-2.4 0-1 .8-1.8 1.9-1.8H18a3.3 3.3 0 0 0 3.3-3.3C21.3 7 17 2.8 12 2.8z"],
                [dots((7.3, 12.2), (9.1, 7.6), (14.2, 6.8), (17.6, 9.8), w=2.2)], []),
    "th-large": ([rect(3.5, 3.5, 7.5, 7.5, 2.2), rect(13, 3.5, 7.5, 7.5, 2.2), rect(3.5, 13, 7.5, 7.5, 2.2), rect(13, 13, 7.5, 7.5, 2.2)], [], []),
    "columns": ([rect(3, 4, 18, 16, 3)], ["M8.9 3.5v17 M15.1 3.5v17"], []),
    "expand": (["M3.6 3.6h6v2.4H6v3.6H3.6z", "M20.4 3.6h-6v2.4H18v3.6h2.4z", "M3.6 20.4h6V18H6v-3.6H3.6z", "M20.4 20.4h-6V18H18v-3.6h2.4z"], [], []),
    "arrows-alt": ([ln("M12 5.5v13 M5.5 12h13", 2), "M12 2l3.8 4.6H8.2z", "M12 22l3.8-4.6H8.2z", "M2 12l4.6-3.8v7.6z", "M22 12l-4.6-3.8v7.6z"], [], []),
    "adjust": ([circ(12, 12, 9.4)], [cut_fill("M12 4.6a7.4 7.4 0 0 0 0 14.8z")], []),
    "chevron-right": ([ln("M9.4 5.6l6.4 6.4-6.4 6.4", 3)], [], []),
    "chevron-left": ([ln("M14.6 5.6L8.2 12l6.4 6.4", 3)], [], []),
    "chevron-down": ([ln("M5.6 9.4l6.4 6.4 6.4-6.4", 3)], [], []),
    "caret-down": (["M5.6 8.6h12.8L12 16.4z"], [], []),
}


HUES = {
    "red":      ("#955545", "#CFA296"),
    "orange":   ("#B26214", "#EB821D"),
    "ochre":    ("#6C4C02", "#E5C06C"),
    "olive":    ("#597417", "#BCD879"),
    "green":    ("#0F6F61", "#7CAFA4"),
    "teal":     ("#097689", "#85D3E0"),
    "blue":     ("#345284", "#91AAD4"),
    "rose":     ("#8A235E", "#D98CB8"),
    "brown":    ("#5C3514", "#D5B090"),
    "graphite": ("#5B6270", "#9CA2AE"),
}
ICON_HUE = {
    "file": "blue", "file-alt": "teal", "file-medical": "green", "file-csv": "olive", "file-excel": "green",
    "file-import": "blue", "file-export": "orange", "sticky-note": "ochre", "folder": "ochre", "folder-plus": "green",
    "folder-open": "orange", "archive": "brown", "book": "brown", "book-open": "teal", "book-reader": "teal",
    "bookmark": "red", "table": "olive", "image": "rose", "headphones": "teal", "film": "rose",
    "closed-captioning": "graphite", "play-circle": "red", "globe": "blue", "link": "teal",
    "external-link-alt": "orange", "cloud": "blue", "highlighter": "red", "tag": "orange", "tags": "red",
    "star": "ochre", "lightbulb": "ochre", "layer-group": "blue", "code-branch": "green",
    "project-diagram": "teal", "chart-bar": "orange", "poll-h": "olive", "keyboard": "graphite",
    "quote-right": "brown", "comment-dots": "rose", "smile": "ochre", "hashtag": "orange",
    "paragraph": "graphite", "heading": "graphite", "align-left": "graphite", "stream": "blue",
    "list": "graphite", "user": "blue", "user-secret": "graphite", "users": "green", "user-friends": "green",
    "plus": "green", "check": "green", "check-double": "teal", "check-square": "blue", "search": "blue",
    "trash-alt": "red", "pen": "ochre", "eraser": "rose", "broom": "orange", "save": "blue",
    "download": "teal", "paste": "brown", "undo": "orange", "redo": "teal", "random": "olive",
    "question": "blue", "th-large": "teal", "columns": "olive",
}
NEUTRAL_CONTEXTS = (".jq-tool-primary", ".jq-tool-danger", ".btn-primary", ".btn-danger", ".btn-success",
                    ".navbar", ".badge-primary", ".alert", ".jq-toast", ".jq-confirmed")


def _parts(items):
    out = []
    for it in items:
        it = it.strip()
        out.append(it if it.startswith("<") else "<path d='%s'/>" % it)
    return "".join(out)


def data_uri(spec) -> str:
    solid, cuts, over = spec
    common = "stroke-linecap='round' stroke-linejoin='round'"
    svg = ("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'>"
           "<defs><mask id='m' maskUnits='userSpaceOnUse' x='0' y='0' width='24' height='24'>"
           "<rect width='24' height='24' fill='#fff'/>"
           "<g fill='none' stroke='#000' stroke-width='1.6' %s>%s</g></mask></defs>"
           "<g mask='url(#m)' fill='#000' stroke='#000' stroke-width='1.2' %s>%s</g>"
           "%s</svg>") % (
        common, _parts(cuts), common, _parts(solid),
        ("<g fill='#000' stroke='#000' stroke-width='1.2' %s>%s</g>" % (common, _parts(over))) if over else "")
    return "url(\"data:image/svg+xml," + urllib.parse.quote(svg, safe="/:=' ").replace(" ", "%20") + "\")"


HEADER = """.fas.jq-i::before { content: ""; }
"""

RULE = """.fas.fa-{n}::before {{ content: ""; display: inline-block; width: 1em; height: 1em; vertical-align: -.14em;
  background: var(--ic, currentColor); -webkit-mask: var(--jq-i-{n}) center / contain no-repeat; mask: var(--jq-i-{n}) center / contain no-repeat; }}
"""


if __name__ == "__main__":
    assert all(h in HUES for h in ICON_HUE.values()), "tono desconocido"
    assert all(n in ICONS for n in ICON_HUE), "icono sin dibujo: %s" % [n for n in ICON_HUE if n not in ICONS]
    root = os.path.join(os.path.dirname(__file__), "..", "..", "src", "joaqda", "ui", "static", "css")
    out = [HEADER, ":root {\n"]
    for name, inner in ICONS.items():
        out.append("  --jq-i-%s: %s;\n" % (name, data_uri(inner)))
    out.append("}\n\n")
    for name in ICONS:
        out.append(RULE.format(n=name))
    out.append("\n:root {\n")
    for h, (light, _dark) in HUES.items():
        out.append("  --hue-%s: %s;\n" % (h, light))
    out.append("}\n:root[data-theme=\"dark\"] {\n")
    for h, (_light, dark) in HUES.items():
        out.append("  --hue-%s: %s;\n" % (h, dark))
    out.append("}\n")
    for name in ICONS:
        if name in ICON_HUE:
            out.append(".fas.fa-%s { --ic: var(--hue-%s); }\n" % (name, ICON_HUE[name]))
    out.append("\n")
    out.append(",\n".join("%s .fas" % c for c in NEUTRAL_CONTEXTS) + " { --ic: currentColor !important; }\n")
    path = os.path.join(root, "joaqda-icons.css")
    with open(path, "w", encoding="utf-8") as f:
        f.write("".join(out))
    print("%d iconos -> %s (%d bytes)" % (len(ICONS), os.path.normpath(path), os.path.getsize(path)))
