"""Genera static/css/joaqda-ownicons.css: el juego de iconos propio de JoaQDA (trazo redondeado de 1.8 sobre rejilla de 24).
Cada icono dibuja un concepto de investigación cualitativa (dato, código, fragmento, memo, comparación...) y no un símbolo genérico.
Uso: python3 scripts/dev/build_ownicons.py   (escribe el CSS y una hoja de contacto en /tmp/ownicons.html)"""
import os, urllib.parse
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'src', 'joaqda', 'ui', 'static', 'css', 'joaqda-ownicons.css')
F = 'fill="currentColor" stroke="none"'      # relleno
ICONS = {
 # DATOS: hoja con esquina doblada; la línea gruesa es lo ya codificado
 'file-alt':   '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 11h6M9 18h6"/><path d="M9 14.5h6" stroke-width="3.2"/>',
 'file':       '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
 'file-medical':'<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M12 11v6M9 14h6"/>',
 'file-csv':   '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M8.5 12h7M8.5 15h7M8.5 18h7M12 12v6"/>',
 'file-excel': '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 12l6 6M15 12l-6 6"/>',
 'file-import':'<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M8 14h7m-3-3 3 3-3 3"/>',
 'file-export':'<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M16 14H9m3-3-3 3 3 3"/>',
 # MEMO: nota con esquina cortada y trazo de lápiz
 'sticky-note':'<path d="M5 4h14v10l-6 6H5z"/><path d="M13 20v-6h6"/><path d="M8.5 9h7M8.5 12.5h3"/>',
 'comment-dots':'<path d="M4 5h16v11H11l-4 4v-4H4z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" stroke-width="2.6"/>',
 'comment-alt':'<path d="M4 5h16v11H11l-4 4v-4H4z"/>',
 'feather-alt':'<path d="M5 19 16 8"/><path d="M14 4c4-1 7 1 6 6-3 4-7 4-9 4l-3 3c-1-4 0-8 6-13z"/>',
 # CÓDIGOS: etiqueta apuntando a la derecha, como las del árbol
 'tag':        '<path d="M4 6h10l6 6-6 6H4z"/><path d="M8 12h.01" stroke-width="3"/>',
 'tags':       '<path d="M3.5 7h8l5 5-5 5h-8z"/><path d="M7 12h.01" stroke-width="3"/><path d="M15 7h2l4.5 5-4.5 5h-2"/>',
 'bookmark':   '<path d="M7 3h10v18l-5-4-5 4z"/>',
 # FRAGMENTO / INCIDENTE: líneas de texto con un tramo entre corchetes
 'highlighter': '<path d="M4 6h16M4 18h10"/><path d="M7.5 9.5h-3v5h3M16.5 9.5h3v5h-3"/><path d="M9.5 12h5" stroke-width="3.2"/>',
 'quote-left': '<path d="M9 7c-3 0-4.5 2-4.5 5v5H10v-5H7c0-2 .8-3 2-3zM19 7c-3 0-4.5 2-4.5 5v5H20v-5h-3c0-2 .8-3 2-3z"/>',
 'quote-right': '<g transform="rotate(180 12 12)"><path d="M9 7c-3 0-4.5 2-4.5 5v5H10v-5H7c0-2 .8-3 2-3zM19 7c-3 0-4.5 2-4.5 5v5H20v-5h-3c0-2 .8-3 2-3z"/></g>',
 'paragraph':  '<path d="M5 5h14M5 10h14M5 15h9M5 20h6"/>',
 'align-left': '<path d="M4 6h16M4 11h10M4 16h16M4 21h8" transform="translate(0 -2)"/>',
 'align-right':'<path d="M4 4h16M10 9h10M4 14h16M12 19h8"/>',
 'heading':    '<path d="M6 5v14M18 5v14M6 12h12"/>',
 'i-cursor':   '<path d="M9 4h6M9 20h6M12 4v16"/>',
 # ORGANIZACIÓN
 'folder':     '<path d="M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4l2 2.5h8a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 19.5H5A1.5 1.5 0 0 1 3.5 18z"/>',
 'folder-open':'<path d="M3.5 18V7a1.5 1.5 0 0 1 1.5-1.5h4l2 2.5h7a1.5 1.5 0 0 1 1.5 1.5V10"/><path d="M3.5 18 6 11.5h15.5L19 18.5H5a1.5 1.5 0 0 1-1.5-.5z"/>',
 'folder-plus':'<path d="M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4l2 2.5h8a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 19.5H5A1.5 1.5 0 0 1 3.5 18z"/><path d="M12 11v5M9.5 13.5h5"/>',
 'layer-group':'<path d="m12 3 9 4.5-9 4.5-9-4.5z"/><path d="m3 12 9 4.5 9-4.5M3 16.5 12 21l9-4.5"/>',
 'archive':    '<path d="M4 5h16v4H4zM5.5 9v10h13V9"/><path d="M10 13h4"/>',
 'sitemap':    '<path d="M9.5 3.5h5v4h-5zM3.5 16.5h5v4h-5zM15.5 16.5h5v4h-5z"/><path d="M12 7.5V12M6 16.5V12h12v4.5"/>',
 'code-branch':'<path d="M7 4v11M7 15a3 3 0 1 0 .01 0"/><path d="M17 7a3 3 0 1 0 .01 0"/><path d="M17 10c0 4-10 2-10 5"/>',
 'project-diagram':'<path d="M3.5 4.5h5v4h-5zM15.5 4.5h5v4h-5zM9.5 15.5h5v4h-5z"/><path d="M8.5 6.5h7M6 8.5v3.5h6v3.5M18 8.5v3.5h-6"/>',
 # ANÁLISIS
 'chart-bar':  '<path d="M4 20h16"/><path d="M6.5 20v-6M11 20V6M15.5 20v-9"/>',
 'poll-h':     '<path d="M4 20V4"/><path d="M4 7h10M4 12h14M4 17h7"/>',
 'table':      '<path d="M4 5h16v14H4zM4 10h16M10 10v9"/>',
 'th-list':    '<path d="M4 5h16v14H4z"/><path d="M4 10h16M4 14.5h16M9.5 5v14"/>',
 'th-large':   '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
 'columns':    '<path d="M4 4h7v16H4zM13 4h7v16h-7z"/><path d="M6.5 9h2M15.5 9h2M6.5 13h2M15.5 15h2"/>',
 'percent':    '<path d="M12 4a8 8 0 1 0 8 8h-8z"/><path d="M15 3.5A8.5 8.5 0 0 1 20.5 9H15z"/>',
 'balance-scale':'<path d="M12 4v16M7 20h10M5 7h14"/><path d="m5 7-3 6h6zM19 7l-3 6h6z"/>',
 'filter':     '<path d="M4 5h16l-6 7.5V19l-4-2v-4.5z"/>',
 'search':     '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5.5 5.5"/>',
 'search-plus':'<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5.5 5.5M10.5 8v5M8 10.5h5"/>',
 'search-minus':'<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5.5 5.5M8 10.5h5"/>',
 'cloud':      '<path d="M7 17.5a3.5 3.5 0 0 1-.4-7A5.5 5.5 0 0 1 17 9.5a4 4 0 0 1 .5 8z"/><path d="M9 14h6" stroke-width="2.6"/>',
 'lightbulb':  '<path d="M9 17c0-2-3-3-3-7a6 6 0 0 1 12 0c0 4-3 5-3 7z"/><path d="M9.5 20.5h5M10 17h4"/>',
 'star':       '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8 6.8 19.6l1-5.8L3.5 9.7l5.9-.8z"/>',
 'user-friends':'<circle cx="8.5" cy="8" r="3"/><circle cx="16" cy="8.5" r="2.5"/><path d="M3.5 19c0-3.3 2.2-5.5 5-5.5s5 2.2 5 5.5M14.5 14c3 0 6 1.5 6 5"/>',
 'users':      '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.3"/><path d="M3.5 19c0-3.3 2.4-5.5 5.5-5.5s5.5 2.2 5.5 5.5M15.5 14.5c3 0 5 1.6 5 4.5"/>',
 'check-double':'<path d="m3.5 12.5 4 4 8-9M11 15l2 2 7.5-9"/>',
 'check':      '<path d="m5 12.5 4.5 4.5L19 7"/>',
 # EDICIÓN / SISTEMA
 'pen':        '<path d="m5 19 1-4 9.5-9.5 3 3L9 18z"/><path d="m14 7 3 3"/>',
 'eraser':     '<path d="m4.5 15 8-9 7 6.5-5 5.5h-6z"/><path d="M9 18.5h10"/>',
 'trash':      '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>',
 'trash-alt':  '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/><path d="M10 11v6M14 11v6"/>',
 'copy':       '<path d="M8 8h11v12H8z"/><path d="M16 8V4H5v12h3"/>',
 'paste':      '<path d="M7 5H5v15h11v-2"/><path d="M9 3h6v3H9zM9 9h10v11H9z"/>',
 'undo': '<path d="m9 14-5-5 5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-4"/>',
 'redo': '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h4"/>',
 'history':    '<path d="M4 12a8 8 0 1 0 2.5-5.8L4 8.5"/><path d="M4 4v4.5h4.5M12 8v4.5l3 2"/>',
 'save':       '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
 'link':       '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
 'thumbtack':  '<path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/>',
 'list':       '<path d="M9 7h11M9 12h11M9 17h11"/><path d="M4.5 7h.01M4.5 12h.01M4.5 17h.01" stroke-width="3"/>',
 'list-ul':    '<path d="M9 7h11M9 12h11M9 17h11"/><path d="M4.5 7h.01M4.5 12h.01M4.5 17h.01" stroke-width="3"/>',
 'list-alt':   '<path d="M4 4h16v16H4z"/><path d="M9 9h8M9 12.5h8M9 16h8"/><path d="M6.8 9h.01M6.8 12.5h.01M6.8 16h.01" stroke-width="2.6"/>',
 'book-open':  '<path d="M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13c-3-.5-6 0-8 1.5z"/><path d="M12 6v13"/>',
 'book':       '<path d="M6 4h12v16H6z"/><path d="M6 17h12M9 8h6"/>',
 'book-reader':'<path d="M12 7c-2-1.5-5-2-8-1.5v12c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-12c-3-.5-6 0-8 1.5z"/><circle cx="12" cy="3.5" r="1.4"/>',
 'user-secret':'<path d="M6 9h12M8 9l1-4.5h6L16 9"/><path d="M6 20c0-4 2.5-6 6-6s6 2 6 6"/><path d="M8.5 11.8h2.2M13.3 11.8h2.2"/>',
}
def uri(body):
    svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.8" '
           'stroke-linecap="round" stroke-linejoin="round">%s</svg>' % body)
    return 'url("data:image/svg+xml,%s")' % urllib.parse.quote(svg, safe="/:=' ").replace(' ', '%20')
def main():
    css = ['/* Generado por scripts/dev/build_ownicons.py: iconos propios de JoaQDA (no editar a mano). */']
    for name, body in ICONS.items():
        css.append('.fas.fa-%s::before { content: ""; display: inline-block; width: 1em; height: 1em; vertical-align: -.14em; '
                   'background: var(--ic, currentColor); -webkit-mask: %s center / contain no-repeat; mask: %s center / contain no-repeat; }'
                   % (name, uri(body), uri(body)))
    open(OUT, 'w').write('\n'.join(css) + '\n')
    cells = ''.join('<div><i class="fas fa-%s"></i><small>%s</small></div>' % (n, n) for n in ICONS)
    open('/tmp/ownicons.html', 'w').write('<link rel="stylesheet" href="file://%s"><style>body{font:12px sans-serif}div{display:inline-block;width:92px;text-align:center;margin:8px}i{font-size:34px;color:#1f4d3a;display:block}</style>%s'
                                           % (os.path.abspath(OUT), cells))
    print(len(ICONS), 'iconos ->', os.path.abspath(OUT))
main()
