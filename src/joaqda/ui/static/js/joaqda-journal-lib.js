/* Lógica pura del Diario de investigación (sin DOM): Markdown seguro, agrupación por mes,
   búsqueda y exportación. La interfaz está en joaqda-journal.js. Se puede probar con node. */
(function(root, factory) {
  if(typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.JQ = root.JQ || {}; root.JQ.journalLib = factory(); }
})(this, function() {
  'use strict';

  /* Tipos de entrada. 'id' vacío = sin tipo. */
  var KINDS = [
    {id: 'reflection', es: 'Reflexión',            en: 'Reflection',           icon: 'fa-feather-alt'},
    {id: 'decision',   es: 'Decisión metodológica', en: 'Methodological decision', icon: 'fa-balance-scale'},
    {id: 'theory',     es: 'Idea teórica',          en: 'Theoretical idea',     icon: 'fa-lightbulb'},
    {id: 'field',      es: 'Trabajo de campo',      en: 'Fieldwork',            icon: 'fa-map-marker-alt'},
    {id: 'todo',       es: 'Pendiente',             en: 'To do',                icon: 'fa-check-square'}
  ];
  function kindById(id) { return KINDS.filter(function(k) { return k.id === id; })[0] || null; }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* Referencias a elementos del proyecto: [[doc:12|Entrevista 1]] · [[code:5|emociones.soledad]] */
  var REF = /\[\[(doc|code):(\d+)(?:\|([^\]\n]{0,200}))?\]\]/g;
  function refToken(kind, id, alias) {
    return '[[' + kind + ':' + id + '|' + String(alias || '').replace(/[\]\[|\n]/g, ' ').replace(/\s+/g, ' ').trim() + ']]';
  }
  function parseRefs(text) {
    var out = [], m, re = new RegExp(REF.source, 'g');
    while((m = re.exec(text || '')) !== null) { out.push({kind: m[1], id: +m[2], alias: m[3] || ''}); }
    return out;
  }
  function stripRefs(text, resolve) {
    return String(text || '').replace(new RegExp(REF.source, 'g'), function(_, kind, id, alias) {
      var r = resolve ? resolve(kind, +id, alias || '') : null;
      return '«' + ((r && r.label) || alias || kind + ' ' + id) + '»';
    });
  }

  /* ── Markdown → HTML. Se escapa TODO primero; solo se reintroducen etiquetas conocidas. ── */
  function inline(escaped, resolve) {
    var hold = [];
    function put(html) { hold.push(html); return '\u0000' + (hold.length - 1) + '\u0000'; }
    var s = escaped;
    s = s.replace(/`([^`\n]+)`/g, function(_, c) { return put('<code>' + c + '</code>'); });
    s = s.replace(new RegExp(REF.source, 'g'), function(_, kind, id, alias) {
      var r = resolve ? resolve(kind, +id, alias ? alias.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"') : '') : null;
      var label = esc((r && r.label) || alias.replace(/&amp;/g, '&') || (kind + ' ' + id));
      var missing = r && r.missing;
      return put('<a href="#" class="jq-jref jq-jref-' + kind + (missing ? ' is-missing' : '') + '" data-kind="' + kind +
                 '" data-id="' + id + '"' + (missing ? ' aria-disabled="true"' : '') + '>' + label + '</a>');
    });
    s = s.replace(/(https?:\/\/[^\s<>"')\]]+[^\s<>"')\].,;:!?])/g, function(u) {
      return put('<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + u + '</a>');
    });
    s = s.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*\w])\*([^*\s][^*\n]*?)\*(?!\*)/g, '$1<em>$2</em>');
    s = s.replace(/(^|[^\w_])_([^_\s][^_\n]*?)_(?![\w_])/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~\n]+?)~~/g, '<del>$1</del>');
    return s.replace(/\u0000(\d+)\u0000/g, function(_, i) { return hold[+i]; });
  }

  function renderMarkdown(text, resolve) {
    var lines = String(text || '').replace(/\u0000/g, '').replace(/\r\n?/g, '\n').split('\n');
    var out = [], para = [], quote = [], list = null, i;
    function flushPara() { if(para.length) { out.push('<p>' + para.map(function(l) { return inline(esc(l), resolve); }).join('<br>') + '</p>'); para = []; } }
    function flushQuote() { if(quote.length) { out.push('<blockquote>' + quote.map(function(l) { return inline(esc(l), resolve); }).join('<br>') + '</blockquote>'); quote = []; } }
    function flushList() { if(list) { out.push('<' + list.tag + (list.tasks ? ' class="jq-j-tasks"' : '') + '>' + list.items.join('') + '</' + list.tag + '>'); list = null; } }
    function flushAll() { flushPara(); flushQuote(); flushList(); }
    for(i = 0; i < lines.length; i++) {
      var line = lines[i], m;
      if(/^\s*$/.test(line)) { flushAll(); continue; }
      if((m = /^(#{1,3})\s+(.*)$/.exec(line))) {
        flushAll();
        var lvl = m[1].length + 1;                                        /* # → h2 … ### → h4 */
        out.push('<h' + lvl + '>' + inline(esc(m[2].trim()), resolve) + '</h' + lvl + '>'); continue;
      }
      if(/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { flushAll(); out.push('<hr>'); continue; }
      if((m = /^>\s?(.*)$/.exec(line))) { flushPara(); flushList(); quote.push(m[1]); continue; }
      if((m = /^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/.exec(line))) {
        flushPara(); flushQuote();
        if(!list || list.tag !== 'ul') { flushList(); list = {tag: 'ul', items: [], tasks: true}; }
        var done = m[1] !== ' ';
        list.items.push('<li class="' + (done ? 'is-done' : '') + '"><input type="checkbox" class="jq-j-check" data-line="' + i + '"' +
                        (done ? ' checked' : '') + '> <span>' + inline(esc(m[2]), resolve) + '</span></li>');
        continue;
      }
      if((m = /^\s*[-*+]\s+(.*)$/.exec(line))) {
        flushPara(); flushQuote();
        if(!list || list.tag !== 'ul' || list.tasks) { flushList(); list = {tag: 'ul', items: []}; }
        list.items.push('<li>' + inline(esc(m[1]), resolve) + '</li>'); continue;
      }
      if((m = /^\s*\d+[.)]\s+(.*)$/.exec(line))) {
        flushPara(); flushQuote();
        if(!list || list.tag !== 'ol') { flushList(); list = {tag: 'ol', items: []}; }
        list.items.push('<li>' + inline(esc(m[1]), resolve) + '</li>'); continue;
      }
      flushQuote(); flushList(); para.push(line);
    }
    flushAll();
    return out.join('\n');
  }

  /* Alterna la casilla de la línea n ("- [ ]" ↔ "- [x]"). Devuelve el texto nuevo. */
  function toggleTask(text, lineIdx) {
    var lines = String(text || '').split('\n');
    if(lineIdx < 0 || lineIdx >= lines.length) { return text; }
    lines[lineIdx] = lines[lineIdx].replace(/^(\s*[-*+]\s+)\[([ xX])\]/, function(_, p, c) { return p + (c === ' ' ? '[x]' : '[ ]'); });
    return lines.join('\n');
  }

  /* ── Texto de apoyo ── */
  function plain(text) {
    return stripRefs(text).replace(/`([^`]*)`/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/[*_~]/g, '')
      .replace(/^\s*(#{1,3}|>|[-+]\s+\[[ xX]\]|[-*+]|\d+[.)])\s*/gm, '').replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function snippet(text, n) {
    var p = plain(text);
    return p.length > n ? p.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : p;
  }
  function firstLine(text) {
    var l = String(text || '').split('\n').map(plain).filter(Boolean)[0] || '';
    return l;
  }
  function titleOf(e) { return (e.title && e.title.trim()) || snippet(firstLine(e.text), 60); }
  function wordCount(text) { var t = plain(text); return t ? t.split(/\s+/).length : 0; }

  function fold(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function matches(e, q) {
    if(!q) { return true; }
    var hay = fold((e.title || '') + '\n' + plain(e.text));
    return fold(q).split(/\s+/).filter(Boolean).every(function(w) { return hay.indexOf(w) !== -1; });
  }

  /* ── Fechas ── */
  function dateOf(e) { var d = new Date(e.date); return isNaN(d.getTime()) ? new Date(0) : d; }
  function fmt(d, locale, opts) {
    try { return new Intl.DateTimeFormat(locale, opts).format(d); } catch(err) { return d.toISOString(); }
  }
  function monthKey(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); }
  function sameDay(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
  /* Valor para <input type="datetime-local"> en hora local. */
  function toLocalInput(iso) {
    var d = new Date(iso); if(isNaN(d.getTime())) { d = new Date(); }
    var p = function(n) { return ('0' + n).slice(-2); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function fromLocalInput(v) { var d = new Date(v); return isNaN(d.getTime()) ? null : d.toISOString(); }

  /* Fijadas primero; después por mes, de más reciente a más antiguo. */
  function group(entries, locale, labels) {
    var sorted = entries.slice().sort(function(a, b) { return dateOf(b) - dateOf(a) || b.id - a.id; });
    var groups = [], map = {};
    var pinned = sorted.filter(function(e) { return e.pinned; });
    if(pinned.length) { groups.push({key: 'pinned', label: (labels && labels.pinned) || 'Pinned', items: pinned}); }
    sorted.filter(function(e) { return !e.pinned; }).forEach(function(e) {
      var d = dateOf(e), k = monthKey(d);
      if(!map[k]) {
        var l = fmt(d, locale, {month: 'long', year: 'numeric'});
        map[k] = {key: k, label: l.charAt(0).toUpperCase() + l.slice(1), items: []}; groups.push(map[k]);
      }
      map[k].items.push(e);
    });
    return groups;
  }

  /* ── Exportación ── */
  function kindLabel(id, es) { var k = kindById(id); return k ? (es ? k.es : k.en) : ''; }
  function toMarkdown(entries, o) {
    o = o || {};
    var es = o.es !== false, locale = o.locale || (es ? 'es' : 'en');
    var sorted = entries.slice().sort(function(a, b) { return dateOf(a) - dateOf(b) || a.id - b.id; });
    var out = ['# ' + (o.title || (es ? 'Diario de investigación' : 'Research journal')), ''];
    sorted.forEach(function(e) {
      var d = fmt(dateOf(e), locale, {dateStyle: 'long', timeStyle: 'short'});
      var t = (e.title && e.title.trim()) || '';
      out.push('## ' + d + (t ? ' — ' + t : ''));
      var meta = [kindLabel(e.kind, es), e.user].filter(Boolean).join(' · ');
      if(meta) { out.push('*' + meta + '*'); }
      out.push('', stripRefs(e.text, o.resolve).trim(), '');
    });
    return out.join('\n');
  }
  function toHtml(entries, o) {
    o = o || {};
    var es = o.es !== false, locale = o.locale || (es ? 'es' : 'en');
    var sorted = entries.slice().sort(function(a, b) { return dateOf(a) - dateOf(b) || a.id - b.id; });
    var plainResolve = function(kind, id, alias) { var r = o.resolve ? o.resolve(kind, id, alias) : null; return {label: (r && r.label) || alias, missing: false}; };
    var title = o.title || (es ? 'Diario de investigación' : 'Research journal');
    var body = sorted.map(function(e) {
      var d = fmt(dateOf(e), locale, {dateStyle: 'long', timeStyle: 'short'});
      var meta = [kindLabel(e.kind, es), e.user].filter(Boolean).map(esc).join(' · ');
      var html = renderMarkdown(e.text, plainResolve).replace(/<a href="#"[^>]*>/g, '<span class="ref">').replace(/<\/a>/g, '</span>')
        .replace(/<input[^>]*checked[^>]*>/g, '☑').replace(/<input[^>]*>/g, '☐');
      return '<article><h2>' + esc(d) + (e.title ? ' — ' + esc(e.title) : '') + '</h2>' +
             (meta ? '<p class="meta">' + meta + '</p>' : '') + html + '</article>';
    }).join('\n');
    return '<!DOCTYPE html><html lang="' + (es ? 'es' : 'en') + '"><head><meta charset="utf-8"><title>' + esc(title) + '</title>' +
      '<style>body{font:16px/1.6 Georgia,serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#15241B}' +
      'h1{font-size:1.8rem}h2{font-size:1.15rem;margin-top:2.2rem;border-top:1px solid #C6CAD2;padding-top:1rem}' +
      '.meta{color:#5B6270;font-style:italic;margin-top:-.4rem}blockquote{margin:1rem 0;padding-left:1rem;border-left:3px solid #B26214;color:#3F4455}' +
      '.ref{font-weight:600;color:#0F6F61}code{background:#eee;padding:0 .25em}</style></head><body><h1>' + esc(title) + '</h1>\n' + body + '\n</body></html>';
  }

  /* Cita de un pasaje del documento, lista para insertar en una entrada. */
  function quoteBlock(text, docId, docName) {
    var body = String(text || '').trim().replace(/\s*\n\s*/g, ' ');
    if(body.length > 1200) { body = body.slice(0, 1199) + '…'; }
    return '> «' + body + '»\n> — ' + (docId ? refToken('doc', docId, docName) : (docName || '')) + '\n\n';
  }

  return {
    KINDS: KINDS, kindById: kindById, esc: esc,
    refToken: refToken, parseRefs: parseRefs, stripRefs: stripRefs,
    renderMarkdown: renderMarkdown, toggleTask: toggleTask,
    plain: plain, snippet: snippet, titleOf: titleOf, wordCount: wordCount, matches: matches, fold: fold,
    dateOf: dateOf, sameDay: sameDay, toLocalInput: toLocalInput, fromLocalInput: fromLocalInput, group: group,
    toMarkdown: toMarkdown, toHtml: toHtml, quoteBlock: quoteBlock
  };
});
