/* Diario de investigación: una página donde se escribe, no un formulario.
 *  · Se abre ya listo para escribir; no hay botón «Añadir»: se guarda solo (y una entrada vacía no se guarda).
 *  · Línea de tiempo por meses (fijadas arriba) + búsqueda + filtro por tipo.
 *  · Markdown ligero con barra de formato; vista «Leer» con enlaces y casillas que se pueden marcar.
 *  · «@» enlaza documentos y códigos; «Citar pasaje» trae el texto que estabas leyendo.
 *  · Exporta todo el diario (.md / .html). Los datos viven en X.data.logbook (ver project_extras.py).
 */
(function() {
  'use strict';
  var JQ = window.JQ;
  if(!JQ || !JQ.journalLib || !JQ.X) { return; }
  var L = JQ.L, h = JQ.h, X = JQ.X, Lib = JQ.journalLib;
  var LOCALE = JQ.ES ? 'es' : 'en';
  var SAVE_DELAY = 800;

  var root = null, el = {};
  var cur = null;                 /* entrada en edición (copia de trabajo; id === null = aún no guardada) */
  var query = '', kindFilter = '';
  var mode = (JQ.store('jq-journal-mode') === 'read') ? 'read' : 'write';
  var dirty = false, saveTimer = null, chain = Promise.resolve(), lastSaved = null;
  var lastSel = null;             /* último pasaje seleccionado en el documento (para «Citar pasaje») */
  var quoteDismissed = false;
  var mention = null;             /* estado del selector de @ */
  var prevFocus = null;

  /* ── Datos ── */
  function entries() { return (X.data && X.data.logbook) || []; }
  function newEntry() {
    return {id: null, date: new Date().toISOString(), updated: '', user: window.user_login || '', title: '', text: '', kind: '', pinned: false};
  }
  function copyOf(e) { return {id: e.id, date: e.date, updated: e.updated || e.date, user: e.user || '', title: e.title || '', text: e.text || '', kind: e.kind || '', pinned: !!e.pinned}; }
  function isEmpty(e) { return !(e.title.trim() || e.text.trim()); }
  function resolve(kind, id, alias) {
    if(kind === 'doc') { var d = (window.documents || {})['' + id]; return d ? {label: d.name} : {label: alias || ('doc ' + id), missing: true}; }
    var t = (window.tags || {})['' + id]; return t ? {label: t.path} : {label: alias || ('código ' + id), missing: true};
  }

  /* ── Guardado ── */
  function setStatus(txt, cls) {
    if(!el.state) { return; }
    el.state.textContent = txt; el.state.className = 'jq-j-state' + (cls ? ' ' + cls : '');
  }
  function touch() {
    cur.updated = new Date().toISOString();
    dirty = true; setStatus(L('Sin guardar…', 'Unsaved…'), 'is-dirty');
    clearTimeout(saveTimer); saveTimer = setTimeout(function() { flush(); }, SAVE_DELAY);
  }
  function flush() {
    clearTimeout(saveTimer);
    var e = cur;
    if(!e || !dirty) { return chain; }
    if(e.id === null && isEmpty(e)) { dirty = false; setStatus(''); return chain; }
    dirty = false;
    setStatus(L('Guardando…', 'Saving…'), 'is-saving');
    chain = chain.then(function() {
      var snap = copyOf(e);
      return X.update(function(d) {
        var row = null;
        if(e.id === null) { e.id = X.nextId(d.logbook); }
        d.logbook.forEach(function(x) { if(x.id === e.id) { row = x; } });
        if(!row) { row = {id: e.id}; d.logbook.push(row); }
        Object.keys(snap).forEach(function(k) { if(k !== 'id') { row[k] = snap[k]; } });
      }).then(function() {
        lastSaved = new Date();
        if(!dirty) { setStatus(L('Guardado', 'Saved'), 'is-saved'); }
        renderList();
      }, function(err) {
        dirty = true;
        setStatus(L('No se pudo guardar. Reintenta al seguir escribiendo.', 'Could not save. It will retry as you type.'), 'is-error');
        JQ.err(L('No se pudo guardar el diario', 'Could not save the journal'))(err);
      });
    });
    return chain;
  }

  /* ── Texto del editor ── */
  function autosize() {
    var ta = el.text; ta.style.height = 'auto';
    ta.style.height = Math.max(ta.scrollHeight, cur && cur.id === null ? 140 : 72) + 'px';
  }
  function replaceRange(start, end, text, selStart, selEnd) {
    var ta = el.text; ta.focus(); ta.setSelectionRange(start, end);
    var ok = false;
    try { ok = document.execCommand('insertText', false, text); } catch(e) { ok = false; }   /* conserva el deshacer del navegador */
    if(!ok) { ta.setRangeText(text, start, end, 'end'); ta.dispatchEvent(new Event('input', {bubbles: true})); }
    ta.setSelectionRange(selStart === undefined ? start + text.length : selStart, selEnd === undefined ? start + text.length : selEnd);
  }
  function wrapSel(pre, post, placeholder) {
    var ta = el.text, s = ta.selectionStart, e = ta.selectionEnd, sel = ta.value.slice(s, e);
    if(!sel && ta.value.slice(e, e + post.length) === post) {                  /* junto al cierre: salir del formato */
      ta.focus(); ta.setSelectionRange(e + post.length, e + post.length); return;
    }
    if(sel && ta.value.slice(s - pre.length, s) === pre && ta.value.slice(e, e + post.length) === post) {   /* ya envuelto → quitar */
      replaceRange(s - pre.length, e + post.length, sel, s - pre.length, s - pre.length + sel.length); return;
    }
    var inner = sel || placeholder;
    replaceRange(s, e, pre + inner + post, s + pre.length, s + pre.length + inner.length);
  }
  function lineBounds() {
    var ta = el.text, v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
    var a = v.lastIndexOf('\n', s - 1) + 1, b = v.indexOf('\n', e); if(b === -1) { b = v.length; }
    return [a, b];
  }
  /* Formatos de línea que se activan/desactivan sobre las líneas seleccionadas. */
  var LINE = {
    quote:  {add: '> ',     has: /^>/,                       strip: /^()>\s?/},
    bullet: {add: '- ',     has: /^\s*[-*+]\s(?!\[[ xX]\])/, strip: /^(\s*)[-*+]\s+/},
    task:   {add: '- [ ] ', has: /^\s*[-*+]\s+\[[ xX]\]\s/,  strip: /^(\s*)[-*+]\s+\[[ xX]\]\s+/}
  };
  var ANY_PREFIX = /^(\s*)(?:[-*+]\s+(?:\[[ xX]\]\s+)?|>\s?)/;
  function toggleLines(kind) {
    var f = LINE[kind], ta = el.text, bd = lineBounds(), lines = ta.value.slice(bd[0], bd[1]).split('\n');
    var all = lines.every(function(l) { return !l.trim() || f.has.test(l); });
    var out = lines.map(function(l) {
      if(!l.trim()) { return l; }
      if(all) { return l.replace(f.strip, function(_, ind) { return ind; }); }
      return l.replace(ANY_PREFIX, function(_, ind) { return ind; }).replace(/^(\s*)/, '$1' + f.add);
    }).join('\n');
    replaceRange(bd[0], bd[1], out, bd[0], bd[0] + out.length);
  }
  function heading() {
    var bd = lineBounds(), line = el.text.value.slice(bd[0], bd[1]), m = /^(#{1,3})\s/.exec(line);
    var next = !m ? '# ' : (m[1].length < 3 ? m[1] + '# ' : '');       /* # → ## → ### → sin título */
    replaceRange(bd[0], bd[1], next + line.replace(/^#{1,3}\s+/, ''), bd[0] + next.length, bd[0] + next.length + line.replace(/^#{1,3}\s+/, '').length);
  }
  function insertBlock(text) {
    var ta = el.text, s = ta.selectionStart, v = ta.value;
    var lead = s > 0 && v[s - 1] !== '\n' ? '\n\n' : (s > 1 && v[s - 2] !== '\n' ? '\n' : '');
    replaceRange(s, ta.selectionEnd, lead + text);
  }
  function insertQuote() {
    var q = currentQuote(); if(!q) { return; }
    insertBlock(Lib.quoteBlock(q.text, q.docId, q.docName));
    quoteDismissed = true; renderQuote(); autosize();
  }

  /* Enter dentro de una lista: continúa la lista; sobre un elemento vacío, la termina. */
  function onEnter(e) {
    if(e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) { return; }
    var ta = el.text; if(ta.selectionStart !== ta.selectionEnd) { return; }
    var bd = lineBounds(), line = ta.value.slice(bd[0], ta.selectionStart);
    var m = /^(\s*)(?:([-*+])\s+\[[ xX]\]\s+|([-*+])\s+|(\d+)([.)])\s+)(.*)$/.exec(line);
    if(!m) { return; }
    e.preventDefault();
    if(!m[6].trim()) { replaceRange(bd[0], ta.selectionStart, '', bd[0], bd[0]); return; }
    var marker = m[2] ? m[2] + ' [ ] ' : (m[3] ? m[3] + ' ' : (+m[4] + 1) + m[5] + ' ');
    replaceRange(ta.selectionStart, ta.selectionEnd, '\n' + m[1] + marker);
  }

  /* ── «@»: enlazar documentos y códigos ── */
  function caretXY(ta, pos) {
    var cs = getComputedStyle(ta), m = h('div', {}), span = h('span', {text: '​'});
    ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'padding', 'borderWidth', 'boxSizing', 'whiteSpace', 'wordWrap', 'overflowWrap', 'tabSize'].forEach(function(p) { m.style[p] = cs[p]; });
    m.style.position = 'absolute'; m.style.visibility = 'hidden'; m.style.width = ta.clientWidth + 'px'; m.style.whiteSpace = 'pre-wrap'; m.style.top = '0'; m.style.left = '-9999px';
    m.textContent = ta.value.slice(0, pos); m.appendChild(span); document.body.appendChild(m);
    var out = {x: span.offsetLeft, y: span.offsetTop, lh: parseFloat(cs.lineHeight) || 24}; m.remove(); return out;
  }
  function candidates(q) {
    var f = Lib.fold(q), out = [];
    Object.keys(window.documents || {}).forEach(function(id) { out.push({kind: 'doc', id: +id, label: window.documents[id].name}); });
    Object.keys(window.tags || {}).forEach(function(id) { out.push({kind: 'code', id: +id, label: window.tags[id].path}); });
    return out.filter(function(c) { return !f || Lib.fold(c.label).indexOf(f) !== -1; }).map(function(c) {
      var i = Lib.fold(c.label).indexOf(f); c.score = (i === 0 ? 0 : (i > 0 ? 1 : 2)) + (c.kind === 'doc' ? 0 : .1); return c;
    }).sort(function(a, b) { return a.score - b.score || a.label.localeCompare(b.label); }).slice(0, 8);
  }
  function closeMention() { if(mention) { mention.box.remove(); mention = null; } }
  function openMention(at, q) {
    var list = candidates(q);
    if(!list.length) { closeMention(); return; }
    if(!mention) {
      mention = {box: h('div', {class: 'jq-j-mention', role: 'listbox', 'aria-label': L('Enlazar con…', 'Link to…')}), idx: 0};
      mention.box.addEventListener('mousedown', function(e) { e.preventDefault(); });
      el.sheet.appendChild(mention.box);
    }
    mention.at = at; mention.q = q; mention.list = list; mention.idx = Math.min(mention.idx, list.length - 1);
    mention.box.innerHTML = '';
    list.forEach(function(c, i) {
      mention.box.appendChild(h('div', {class: 'jq-j-mi' + (i === mention.idx ? ' is-on' : ''), role: 'option', 'aria-selected': i === mention.idx ? 'true' : 'false',
        onmousedown: function() { pickMention(i); }}, [
        h('i', {class: 'fas ' + (c.kind === 'doc' ? 'fa-file-alt' : 'fa-tag'), 'aria-hidden': 'true'}),
        h('span', {class: 'jq-j-mi-l', text: c.label}),
        h('small', {text: c.kind === 'doc' ? L('Documento', 'Document') : L('Código', 'Code')})
      ]));
    });
    var p = caretXY(el.text, at), tr = el.text.getBoundingClientRect(), sr = el.sheet.getBoundingClientRect();
    mention.box.style.left = Math.min(tr.left - sr.left + p.x, sr.width - 300) + 'px';
    mention.box.style.top = (tr.top - sr.top + p.y + p.lh + 4) + 'px';
  }
  function pickMention(i) {
    var c = mention.list[i], at = mention.at, end = el.text.selectionStart;
    closeMention();
    replaceRange(at, end, Lib.refToken(c.kind, c.id, c.label) + ' ');
  }
  function checkMention() {
    var ta = el.text, pos = ta.selectionStart, before = ta.value.slice(0, pos);
    var m = /(^|[\s(])@([^\s@\[\]]{0,40})$/.exec(before);
    if(!m || ta.selectionStart !== ta.selectionEnd) { closeMention(); return; }
    openMention(pos - m[2].length - 1, m[2]);
  }
  function onMentionKey(e) {
    if(!mention) { return false; }
    if(e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); mention.idx = (mention.idx + (e.key === 'ArrowDown' ? 1 : -1) + mention.list.length) % mention.list.length; openMention(mention.at, mention.q); return true;
    }
    if(e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickMention(mention.idx); return true; }
    if(e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMention(); return true; }
    return false;
  }

  /* ── Pasaje que se estaba leyendo ── */
  function trackSelection() {
    document.addEventListener('selectionchange', function() {
      if(root && !root.hidden) { return; }
      var s = window.getSelection && window.getSelection(), c = JQ.$id('document-contents');
      if(!s || !c || s.isCollapsed || !s.rangeCount || !c.contains(s.anchorNode) || !c.contains(s.focusNode)) { return; }
      var t = s.toString().trim();
      if(t.length < 2) { return; }
      var id = window.current_document, d = id !== null && id !== undefined ? window.documents['' + id] : null;
      lastSel = {text: t, docId: d ? +id : null, docName: d ? d.name : '', at: Date.now()};
      quoteDismissed = false;
    });
    var _load = window.loadDocument;
    window.loadDocument = function(id) { lastSel = null; return _load.apply(this, arguments); };
  }
  function currentQuote() {
    if(!lastSel || quoteDismissed) { return null; }
    if(lastSel.docId !== null && String(window.current_document) !== String(lastSel.docId)) { return null; }
    return lastSel;
  }
  function renderQuote() {
    var q = currentQuote();
    el.quote.hidden = !q || mode === 'read';
    el.quoteBtn.disabled = !currentQuote();
    if(!q) { return; }
    el.quoteText.textContent = '«' + (q.text.length > 140 ? q.text.slice(0, 139) + '…' : q.text) + '»';
    el.quoteDoc.textContent = q.docName ? ' — ' + q.docName : '';
  }

  /* ── Lista (línea de tiempo) ── */
  function dayBadge(d) {
    return h('span', {class: 'jq-j-day', 'aria-hidden': 'true'}, [
      h('b', {text: String(d.getDate())}),
      h('small', {text: d.toLocaleDateString(LOCALE, {weekday: 'short'}).replace('.', '')})
    ]);
  }
  function itemEl(e, active) {
    var d = Lib.dateOf(e), t = Lib.titleOf(e), k = Lib.kindById(e.kind);
    /* Sin título propio, el título ya es la primera línea: el fragmento muestra lo que sigue. */
    var snip = Lib.snippet((e.title && e.title.trim()) ? e.text : String(e.text || '').split('\n').filter(function(l) { return l.trim(); }).slice(1).join('\n'), 110);
    var b = h('button', {type: 'button', class: 'jq-j-item' + (active ? ' is-active' : '') + (e.id === null ? ' is-draft' : ''), role: 'listitem',
      'aria-current': active ? 'true' : null,
      title: d.toLocaleString(LOCALE, {dateStyle: 'full', timeStyle: 'short'}),
      onclick: function() { openEntry(e.id); }}, [
      dayBadge(d),
      h('span', {class: 'jq-j-item-body'}, [
        h('span', {class: 'jq-j-item-title' + (t ? '' : ' is-empty'), text: t || (e.id === null ? L('Entrada nueva', 'New entry') : L('Sin título', 'Untitled'))}),
        snip && snip !== t ? h('span', {class: 'jq-j-item-snip', text: snip}) : null
      ]),
      h('span', {class: 'jq-j-item-flags'}, [
        e.pinned ? h('i', {class: 'fas fa-thumbtack', title: L('Fijada', 'Pinned')}) : null,
        k ? h('span', {class: 'jq-j-dot jq-j-k-' + k.id, title: L(k.es, k.en)}) : null
      ])
    ]);
    return b;
  }
  function renderList() {
    if(!el.entries) { return; }
    var all = entries(), shown = all.filter(function(e) { return (!kindFilter || e.kind === kindFilter) && Lib.matches(e, query); });
    var top = el.entries.scrollTop;
    el.entries.innerHTML = '';
    if(cur && cur.id === null && !query && !kindFilter) { el.entries.appendChild(itemEl(cur, true)); }
    if(!all.length && !(cur && cur.id === null)) {
      el.entries.appendChild(h('p', {class: 'jq-j-none', text: L('Todavía no hay entradas.', 'No entries yet.')}));
    } else if(!shown.length && (query || kindFilter)) {
      el.entries.appendChild(h('p', {class: 'jq-j-none', text: query ? L('Nada coincide con «' + query + '».', 'Nothing matches “' + query + '”.') : L('No hay entradas de ese tipo.', 'No entries of that kind.')}));
    }
    Lib.group(shown, LOCALE, {pinned: L('Fijadas', 'Pinned')}).forEach(function(g) {
      el.entries.appendChild(h('div', {class: 'jq-j-group', role: 'presentation'}, [
        h('div', {class: 'jq-j-group-h', text: g.label}),
        h('div', {role: 'list'}, g.items.map(function(e) { return itemEl(e, cur && cur.id === e.id); }))
      ]));
    });
    el.entries.scrollTop = top;
    var n = all.length;
    el.count.textContent = n ? (n === 1 ? L('1 entrada', '1 entry') : n + L(' entradas', ' entries')) : '';
    el.exportBtn.disabled = !n;
    if(el.sheet) { el.sheet.classList.toggle('is-drafting', !!(cur && cur.id === null)); var blk = el.doc.querySelector('.jq-j-block.is-active'); if(blk && cur && cur.id !== null) { blk.id = 'jq-jb-' + cur.id; blk.setAttribute('data-id', cur.id); } }
  }

  /* ── Documento continuo: todas las entradas, una tras otra, en una sola página ── */
  function docEntries() {
    var list = entries().filter(function(e) { return (!kindFilter || e.kind === kindFilter) && Lib.matches(e, query) || (cur && cur.id === e.id); });
    return list.slice().sort(function(a, b) { return Lib.dateOf(a) - Lib.dateOf(b) || (a.id - b.id); });
  }
  function blockHead(e) {
    var k = Lib.kindById(e.kind);
    return h('div', {class: 'jq-j-bhead'}, [
      h('span', {class: 'jq-j-bdate', text: longDate(e)}),
      e.pinned ? h('i', {class: 'fas fa-thumbtack', title: L('Fijada', 'Pinned')}) : null,
      k ? h('span', {class: 'jq-j-bkind jq-j-k-' + k.id, text: L(k.es, k.en)}) : null
    ]);
  }
  function staticBlock(e) {
    var t = (e.title || '').trim();
    var b = h('article', {class: 'jq-j-block', id: 'jq-jb-' + e.id, 'data-id': String(e.id), tabindex: '0', title: L('Clic para editar', 'Click to edit')}, [
      blockHead(e),
      t ? h('h3', {class: 'jq-j-btitle', text: t}) : null,
      h('div', {class: 'jq-j-static jq-j-read', unsafeHtml: Lib.renderMarkdown(e.text || '', resolve) || '<p class="jq-j-read-empty">' + Lib.esc(L('Entrada vacía.', 'Empty entry.')) + '</p>'})
    ]);
    return b;
  }
  function renderDoc(anchorId) {
    if(!el.doc) { return; }
    var anchor = anchorId !== undefined && anchorId !== null ? document.getElementById('jq-jb-' + anchorId) : null;
    var off = anchor ? anchor.getBoundingClientRect().top : 0;
    el.holder.appendChild(el.active);                       /* el editor sobrevive a la reconstrucción */
    el.doc.innerHTML = '';
    var list = docEntries(), made = false;
    list.forEach(function(e) {
      if(cur && cur.id === e.id) {
        var b = h('article', {class: 'jq-j-block is-active', id: 'jq-jb-' + e.id, 'data-id': String(e.id)}, [blockHead(cur), el.active]);
        el.doc.appendChild(b); made = true;
      } else { el.doc.appendChild(staticBlock(e)); }
    });
    if(cur && cur.id === null) {
      el.doc.appendChild(h('article', {class: 'jq-j-block is-active is-draft', id: 'jq-jb-new'}, [blockHead(cur), el.active])); made = true;
    }
    if(!list.length && !made) { el.doc.appendChild(h('p', {class: 'jq-j-none', text: L('Nada coincide con el filtro.', 'Nothing matches the filter.')})); }
    el.doc.appendChild(el.tail);
    el.sheet.classList.toggle('is-drafting', !!(cur && cur.id === null));
    if(anchor) {
      var again = document.getElementById('jq-jb-' + anchorId);
      if(again) { el.scroll.scrollTop += again.getBoundingClientRect().top - off; }
    }
  }
  function scrollToActive(smooth) {
    var b = el.doc.querySelector('.jq-j-block.is-active');
    if(!b) { return; }
    var top = b.getBoundingClientRect().top - el.scroll.getBoundingClientRect().top + el.scroll.scrollTop - 12;
    if(cur && cur.id === null) { top = el.scroll.scrollHeight; }
    try { el.scroll.scrollTo({top: top, behavior: smooth ? 'smooth' : 'auto'}); } catch(e) { el.scroll.scrollTop = top; }
  }

  /* ── Página ── */
  function longDate(e) {
    var t = Lib.dateOf(e).toLocaleString(LOCALE, {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'});
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  /* Capa bajo el cuadro de texto: atenúa los marcadores y destaca los enlaces. Solo cambia colores y fondos
     (nunca negrita, cursiva ni márgenes) para que cada carácter ocupe el mismo ancho que en el cuadro. */
  function mirrorHtml(text) {
    return Lib.esc(text).split('\n').map(function(l) {
      var m = /^(#{1,3}\s)(.*)$/.exec(l), cls = '';
      if(m) { l = '<span class="m-mark">' + m[1] + '</span>' + m[2]; cls = 'm-h'; }
      else if((m = /^(&gt;\s?)(.*)$/.exec(l))) { l = '<span class="m-mark">' + m[1] + '</span>' + m[2]; cls = 'm-q'; }
      else if((m = /^(\s*[-*+]\s+(?:\[[ xX]\]\s+)?)(.*)$/.exec(l))) { l = '<span class="m-mark">' + m[1] + '</span>' + m[2]; }
      l = l.replace(/\[\[(doc|code):(\d+)\|([^\]\n]*)\]\]/g, function(_, k, id, name) {
        return '<span class="m-ref"><span class="m-mark">[[' + k + ':' + id + '|</span><span class="m-name">' + name + '</span><span class="m-mark">]]</span></span>';
      });
      l = l.replace(/(\*\*)([^*\n]+?)(\*\*)/g, '<span class="m-mark">$1</span>$2<span class="m-mark">$3</span>');
      return cls ? '<span class="' + cls + '">' + l + '</span>' : l;
    }).join('\n') + '\n';
  }
  function syncMirror() {
    try { el.mirror.innerHTML = mirrorHtml(el.text.value); el.edit.classList.add('has-mirror'); }
    catch(e) { el.edit.classList.remove('has-mirror'); }
  }
  function renderRead() {
    el.read.innerHTML = Lib.renderMarkdown(cur.text, resolve) || '<p class="jq-j-read-empty">' + Lib.esc(L('Esta entrada está vacía.', 'This entry is empty.')) + '</p>';
  }
  function setMode(m) {
    mode = m; JQ.store('jq-journal-mode', m);
    root.classList.toggle('is-read', m === 'read');
    el.modeW.setAttribute('aria-pressed', m === 'write' ? 'true' : 'false'); el.modeR.setAttribute('aria-pressed', m === 'read' ? 'true' : 'false');
    el.edit.hidden = m === 'read'; el.read.hidden = m !== 'read'; el.fmt.hidden = m === 'read';
    if(m === 'read') { renderRead(); closeMention(); } else { syncMirror(); autosize(); }
    renderQuote();
  }
  function load(e, anchor) {
    cur = e || newEntry(); dirty = false; closeMention();
    el.title.value = cur.title; el.text.value = cur.text;
    el.kind.value = cur.kind; el.pin.setAttribute('aria-pressed', cur.pinned ? 'true' : 'false'); el.pin.classList.toggle('is-on', !!cur.pinned);
    el.date.textContent = longDate(cur);
    el.who.textContent = cur.user ? ' · ' + cur.user : '';
    el.del.disabled = cur.id === null;
    setStatus(cur.id === null ? '' : L('Guardado', 'Saved'), cur.id === null ? '' : 'is-saved');
    renderDoc(anchor);
    updateCount(); setMode(mode); syncMirror(); renderList(); renderQuote();
    if(anchor === undefined || anchor === null) { scrollToActive(false); }
    root.classList.remove('show-list');
  }
  function updateCount() {
    var w = Lib.wordCount(cur ? cur.text : ''); el.words.textContent = w ? (w === 1 ? L('1 palabra', '1 word') : w + L(' palabras', ' words')) : '';
  }
  function openEntry(id, anchorId) {
    if(cur && cur.id === id) { if(mode === 'write') { el.text.focus(); } return; }
    flush().then(function() {
      var e = id === null ? null : entries().filter(function(x) { return x.id === id; })[0];
      load(e ? copyOf(e) : null, anchorId);
      if(id === null || mode === 'write') { focusWriting(); }
    });
  }
  function startNew() {
    flush().then(function() {
      if(cur && cur.id === null && isEmpty(cur)) { focusWriting(); return; }      /* ya hay una en blanco */
      load(null); focusWriting();
    });
  }
  function focusWriting() { if(mode === 'read') { setMode('write'); } el.text.focus(); }

  /* ── Acciones ── */
  function download(name, mime, content) {
    var a = h('a', {href: URL.createObjectURL(new Blob([content], {type: mime + ';charset=utf-8'})), download: name});
    document.body.appendChild(a); a.click(); setTimeout(function() { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function exportAll(fmt) {
    flush().then(function() {
      var list = entries().filter(function(e) { return !isEmpty(copyOf(e)); });
      var o = {es: JQ.ES, locale: LOCALE, resolve: resolve, title: (window.project_name ? window.project_name + ' — ' : '') + L('Diario de investigación', 'Research journal')};
      var stamp = new Date().toISOString().slice(0, 10), base = 'diario-' + (window.project_name || 'proyecto').replace(/[^\w\-]+/g, '_') + '-' + stamp;
      if(fmt === 'md') { download(base + '.md', 'text/markdown', Lib.toMarkdown(list, o)); }
      else { download(base + '.html', 'text/html', Lib.toHtml(list, o)); }
    });
  }
  function removeEntry() {
    if(!cur || cur.id === null) { return; }
    var id = cur.id;
    JQ.confirm(L('Eliminar entrada', 'Delete entry'), L('¿Eliminar esta entrada del diario? No se puede deshacer.', 'Delete this journal entry? This cannot be undone.'), L('Eliminar', 'Delete'), function() {
      clearTimeout(saveTimer); dirty = false;
      return chain.then(function() { return X.update(function(d) { d.logbook = d.logbook.filter(function(x) { return x.id !== id; }); }); }).then(function() {
        load(null); renderList();
        JQ.toast(L('Entrada eliminada', 'Entry deleted'));
      }, JQ.err(L('No se pudo eliminar', 'Could not delete')));
    }, true);
  }
  function followRef(a) {
    if(a.classList.contains('is-missing')) { JQ.toast(L('Ese elemento ya no existe en el proyecto.', 'That item no longer exists in the project.')); return; }
    var id = +a.getAttribute('data-id'), kind = a.getAttribute('data-kind');
    flush().then(function() {
      close(true);
      if(kind === 'doc') {
        window.history.pushState({document_id: id}, '', JQ.url('/project/' + window.project_id + '/document/' + id));
        window.loadDocument(id);
      } else if(window.tags['' + id]) { window.loadTag(window.tags['' + id].path); }
    });
  }

  /* ── Montaje ── */
  function btn(cls, icon, label, title, onclick) {
    return h('button', {type: 'button', class: cls, title: title || label, 'aria-label': title || label, onclick: onclick}, [
      icon ? h('i', {class: 'fas ' + icon, 'aria-hidden': 'true'}) : null, label ? h('span', {text: label}) : null]);
  }
  function build() {
    el.search = h('input', {type: 'search', class: 'form-control jq-j-search', placeholder: L('Buscar en el diario', 'Search the journal'), 'aria-label': L('Buscar en el diario', 'Search the journal'),
      oninput: function() { query = el.search.value.trim(); renderList(); }});
    el.filter = h('select', {class: 'form-control jq-j-filter', 'aria-label': L('Filtrar por tipo', 'Filter by kind'), onchange: function() { kindFilter = el.filter.value; renderList(); }},
      [h('option', {value: '', text: L('Todos los tipos', 'All kinds')})].concat(Lib.KINDS.map(function(k) { return h('option', {value: k.id, text: L(k.es, k.en)}); })));
    el.entries = h('div', {class: 'jq-j-entries'});
    el.count = h('span', {class: 'jq-j-count'});
    el.exportBtn = btn('jq-j-link', 'fa-download', L('Exportar', 'Export'), L('Exportar todo el diario', 'Export the whole journal'), function() {
      JQ.menuAtEl(el.exportBtn, [
        {label: L('Documento de texto (.md)', 'Text document (.md)'), icon: 'fa-file-alt', action: function() { exportAll('md'); }},
        {label: L('Página web (.html, se abre en Word)', 'Web page (.html, opens in Word)'), icon: 'fa-file-code', action: function() { exportAll('html'); }}
      ]);
    });
    el.exportBtn.setAttribute('data-jq-menu', '');          /* para que el gestor de menús no lo cierre con el mismo clic */
    var list = h('aside', {class: 'jq-j-list', 'aria-label': L('Entradas del diario', 'Journal entries')}, [
      h('div', {class: 'jq-j-list-head'}, [
        h('h2', {class: 'jq-j-h', text: L('Diario', 'Journal')}),
        btn('btn btn-primary jq-j-new', 'fa-plus', L('Nueva entrada', 'New entry'), L('Nueva entrada (Alt+N)', 'New entry (Alt+N)'), startNew)
      ]),
      h('div', {class: 'jq-j-filters'}, [el.search, el.filter]),
      el.entries,
      h('div', {class: 'jq-j-list-foot'}, [el.count, el.exportBtn])
    ]);

    el.modeW = btn('jq-j-seg', 'fa-pen', L('Escribir', 'Write'), null, function() { setMode('write'); el.text.focus(); });
    el.modeR = btn('jq-j-seg', 'fa-book-open', L('Leer', 'Read'), null, function() { setMode('read'); });
    el.fmt = h('div', {class: 'jq-j-fmt', role: 'toolbar', 'aria-label': L('Formato', 'Formatting')}, [
      btn('jq-j-f jq-j-f-b', null, 'B', L('Negrita (Ctrl+B)', 'Bold (Ctrl+B)'), function() { wrapSel('**', '**', L('texto', 'text')); }),
      btn('jq-j-f jq-j-f-i', null, 'I', L('Cursiva (Ctrl+I)', 'Italic (Ctrl+I)'), function() { wrapSel('*', '*', L('texto', 'text')); }),
      btn('jq-j-f', 'fa-heading', L('Título', 'Heading'), L('Título (repite para cambiar el nivel)', 'Heading (repeat to change level)'), heading),
      btn('jq-j-f', 'fa-quote-right', L('Cita', 'Quote'), null, function() { toggleLines('quote'); }),
      btn('jq-j-f', 'fa-list-ul', L('Lista', 'List'), null, function() { toggleLines('bullet'); }),
      btn('jq-j-f', 'fa-check-square', L('Tareas', 'Tasks'), null, function() { toggleLines('task'); }),
      h('span', {class: 'jq-j-fsep', 'aria-hidden': 'true'}),
      btn('jq-j-f', 'fa-at', L('Enlazar', 'Link'), L('Enlazar un documento o un código (también escribiendo @)', 'Link a document or code (or just type @)'), function() {
        var ta = el.text, s = ta.selectionStart; replaceRange(s, ta.selectionEnd, (s > 0 && /\S/.test(ta.value[s - 1]) ? ' @' : '@')); checkMention();
      })
    ]);
    el.quoteBtn = btn('jq-j-f', 'fa-quote-left', L('Citar pasaje', 'Quote passage'), L('Inserta el texto que seleccionaste en el documento', 'Insert the text you selected in the document'), insertQuote);
    el.fmt.appendChild(el.quoteBtn);

    el.kind = h('select', {class: 'jq-j-kind', 'aria-label': L('Tipo de entrada', 'Entry kind'), onchange: function() { cur.kind = el.kind.value; touch(); renderList(); }},
      [h('option', {value: '', text: L('Sin tipo', 'No kind')})].concat(Lib.KINDS.map(function(k) { return h('option', {value: k.id, text: L(k.es, k.en)}); })));
    el.pin = btn('jq-j-icon', 'fa-thumbtack', null, L('Fijar al principio de la lista', 'Pin to the top of the list'), function() {
      cur.pinned = !cur.pinned; el.pin.setAttribute('aria-pressed', cur.pinned ? 'true' : 'false'); el.pin.classList.toggle('is-on', cur.pinned); touch();
      if(cur.id !== null) { flush(); }
    });
    el.del = btn('jq-j-icon is-danger', 'fa-trash-alt', null, L('Eliminar esta entrada', 'Delete this entry'), removeEntry);
    el.listToggle = btn('jq-j-icon jq-j-listtoggle', 'fa-bars', null, L('Mostrar la lista de entradas', 'Show the entry list'), function() { root.classList.toggle('show-list'); });
    var bar = h('div', {class: 'jq-j-bar'}, [
      el.listToggle,
      h('div', {class: 'jq-j-seggrp', role: 'group', 'aria-label': L('Modo', 'Mode')}, [el.modeW, el.modeR]),
      el.fmt,
      h('span', {class: 'jq-j-spacer'}),
      el.kind, el.pin, el.del,
      btn('jq-j-icon', 'fa-times', null, L('Cerrar el diario (Esc)', 'Close the journal (Esc)'), function() { close(); })
    ]);

    el.quoteText = h('span', {class: 'jq-j-q-text'}); el.quoteDoc = h('span', {class: 'jq-j-q-doc'});
    el.quote = h('div', {class: 'jq-j-quote', hidden: true}, [
      h('i', {class: 'fas fa-quote-left', 'aria-hidden': 'true'}),
      h('span', {class: 'jq-j-q-body'}, [h('span', {class: 'jq-j-q-lead', text: L('Estabas leyendo: ', 'You were reading: ')}), el.quoteText, el.quoteDoc]),
      h('button', {type: 'button', class: 'btn btn-sm btn-outline-primary', text: L('Citar', 'Quote'), onclick: insertQuote}),
      h('button', {type: 'button', class: 'jq-j-icon', title: L('Descartar', 'Dismiss'), 'aria-label': L('Descartar', 'Dismiss'), onclick: function() { quoteDismissed = true; renderQuote(); }}, [h('i', {class: 'fas fa-times', 'aria-hidden': 'true'})])
    ]);

    el.title = h('input', {type: 'text', class: 'jq-j-title', maxlength: 200, placeholder: L('Título (opcional)', 'Title (optional)'), 'aria-label': L('Título de la entrada', 'Entry title'),
      oninput: function() { cur.title = el.title.value; touch(); },
      onkeydown: function(e) { if(e.key === 'Enter') { e.preventDefault(); if(mode === 'write') { el.text.focus(); } } }});
    el.date = h('button', {type: 'button', class: 'jq-j-date', title: L('Cambiar la fecha y la hora', 'Change date and time'), onclick: function() {
      el.dateIn.value = Lib.toLocalInput(cur.date); el.dateIn.hidden = false; el.date.hidden = true; el.dateIn.focus(); try { el.dateIn.showPicker(); } catch(e) {   }
    }});
    el.dateIn = h('input', {type: 'datetime-local', class: 'jq-j-datein', hidden: true, 'aria-label': L('Fecha y hora', 'Date and time'),
      onchange: function() { var iso = Lib.fromLocalInput(el.dateIn.value); if(iso) { cur.date = iso; el.date.textContent = longDate(cur); touch(); renderList(); renderDoc(cur.id); } },
      onblur: function() { el.dateIn.hidden = true; el.date.hidden = false; }});
    el.who = h('span', {class: 'jq-j-who'});
    el.text = h('textarea', {class: 'jq-j-text', spellcheck: 'true', placeholder: L('Escribe lo que pensaste, decidiste o notaste hoy…\n\nEscribe @ para enlazar un documento o un código.\nUn guion y un espacio crean una lista; el signo > crea una cita.', 'Write what you thought, decided or noticed today…\n\nType @ to link a document or a code.\nA dash and a space start a list; the > sign starts a quote.'),
      'aria-label': L('Texto de la entrada', 'Entry text'),
      oninput: function() { cur.text = el.text.value; touch(); syncMirror(); autosize(); updateCount(); checkMention(); },
      onkeydown: function(e) {
        if(onMentionKey(e)) { return; }
        if((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'b' || e.key === 'B')) { e.preventDefault(); wrapSel('**', '**', L('texto', 'text')); return; }
        if((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'i' || e.key === 'I')) { e.preventDefault(); wrapSel('*', '*', L('texto', 'text')); return; }
        onEnter(e);
      },
      onkeyup: function(e) { if(e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') { checkMention(); } },
      onclick: checkMention, onblur: function() { setTimeout(closeMention, 120); flush(); }});
    el.mirror = h('div', {class: 'jq-j-mirror', 'aria-hidden': 'true'});
    el.edit = h('div', {class: 'jq-j-edit'}, [el.mirror, el.text]);
    el.read = h('div', {class: 'jq-j-read', hidden: true,
      onclick: function(e) {
        var a = e.target.closest && e.target.closest('a.jq-jref'); if(a) { e.preventDefault(); followRef(a); }
      },
      onchange: function(e) {
        if(!e.target.classList || !e.target.classList.contains('jq-j-check')) { return; }
        cur.text = Lib.toggleTask(cur.text, +e.target.getAttribute('data-line')); el.text.value = cur.text; syncMirror(); touch(); renderRead(); flush();
      }});
    el.active = h('div', {class: 'jq-j-active'}, [
      el.title,
      h('div', {class: 'jq-j-meta'}, [el.date, el.dateIn, el.who]),
      el.edit, el.read
    ]);
    el.holder = h('div', {hidden: true});
    el.tail = h('button', {type: 'button', class: 'jq-j-tail', onclick: startNew}, [h('i', {class: 'fas fa-plus', 'aria-hidden': 'true'}), h('span', {text: L('Nueva entrada', 'New entry')})]);
    el.doc = h('div', {class: 'jq-j-doc'});
    el.doc.addEventListener('click', function(e) {
      if(el.read.contains(e.target)) { return; }
      var a = e.target.closest && e.target.closest('a.jq-jref'); if(a) { e.preventDefault(); followRef(a); return; }
      if(e.target.classList && e.target.classList.contains('jq-j-check')) { return; }
      var blk = e.target.closest && e.target.closest('.jq-j-block:not(.is-active)');
      if(blk && mode === 'write' && blk.getAttribute('data-id')) { openEntry(+blk.getAttribute('data-id'), +blk.getAttribute('data-id')); }
    });
    el.doc.addEventListener('keydown', function(e) {
      var blk = e.target.classList && e.target.classList.contains('jq-j-block') ? e.target : null;
      if(blk && (e.key === 'Enter') && !blk.classList.contains('is-active')) { e.preventDefault(); openEntry(+blk.getAttribute('data-id'), +blk.getAttribute('data-id')); }
    });
    el.doc.addEventListener('change', function(e) {      /* casillas de entradas que no se están editando */
      var c = e.target; if(!c.classList || !c.classList.contains('jq-j-check')) { return; }
      var blk = c.closest('.jq-j-block'); if(!blk || blk.classList.contains('is-active')) { return; }
      var id = +blk.getAttribute('data-id'), line = +c.getAttribute('data-line');
      X.update(function(d) { d.logbook.forEach(function(x) { if(x.id === id) { x.text = Lib.toggleTask(x.text, line); } }); })
        .then(function() { renderDoc(id); }, JQ.err(L('No se pudo guardar', 'Could not save')));
    });
    el.sheet = h('div', {class: 'jq-j-sheet'}, [el.doc, el.holder]);
    el.scroll = h('div', {class: 'jq-j-scroll'}, [el.sheet]);
    el.state = h('span', {class: 'jq-j-state', role: 'status', 'aria-live': 'polite'});
    el.words = h('span', {class: 'jq-j-words'});
    var main = h('div', {class: 'jq-j-main'}, [
      bar, el.quote, el.scroll,
      h('div', {class: 'jq-j-status'}, [el.state, h('span', {class: 'jq-j-spacer'}), el.words,
        h('span', {class: 'jq-j-hint', text: 'Alt+Mayús+J'.replace('Mayús', JQ.ES ? 'Mayús' : 'Shift')})])
    ]);
    root = h('section', {id: 'jq-journal', class: 'jq-journal', role: 'region', 'aria-label': L('Diario de investigación', 'Research journal'), hidden: true}, [list, main]);
    root.addEventListener('keydown', function(e) {
      if(e.key === 'Escape' && !document.querySelector('.modal.show') && !document.querySelector('.jq-menu')) { e.preventDefault(); close(); }
      else if(e.altKey && !e.ctrlKey && !e.shiftKey && e.code === 'KeyN') { e.preventDefault(); startNew(); }
    });
    var ws = JQ.$id('jq-workspace') || document.body;
    ws.appendChild(root);
    window.addEventListener('resize', function() { if(!root.hidden && mode === 'write') { autosize(); } });
  }

  /* ── Abrir / cerrar ── */
  function open() {
    if(!root) { build(); }
    if(!root.hidden) { return; }
    prevFocus = document.activeElement;
    root.hidden = false; document.body.classList.add('jq-journal-open');
    quoteDismissed = false;
    X.ready.then(function() {
      var e = cur && cur.id !== null ? entries().filter(function(x) { return x.id === cur.id; })[0] : null;
      if(!cur || (cur.id !== null && !e)) { load(null); } else { load(cur.id === null ? cur : copyOf(e)); }
      if(mode === 'write') { el.text.focus(); }
      autosize();
    });
  }
  function close(skipFocus) {
    if(!root || root.hidden) { return; }
    flush(); closeMention();
    root.hidden = true; document.body.classList.remove('jq-journal-open');
    if(!skipFocus && prevFocus && document.contains(prevFocus) && prevFocus.focus) { try { prevFocus.focus(); } catch(e) {   } }
  }
  function toggle() { if(root && !root.hidden) { close(); } else { open(); } }

  trackSelection();
  document.addEventListener('keydown', function(e) {
    if(e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyJ')) { e.preventDefault(); e.stopPropagation(); toggle(); }
  }, true);
  window.addEventListener('beforeunload', function(e) { if(dirty) { flush(); e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('visibilitychange', function() { if(document.hidden && dirty) { flush(); } });

  JQ.journal = {open: open, close: close, toggle: toggle, flush: flush};
})();
