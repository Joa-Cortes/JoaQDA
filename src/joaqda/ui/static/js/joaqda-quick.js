/* JoaQDA · codificación rápida y menús de clic derecho
 *
 * 1. Al seleccionar texto ya NO aparece ninguna ventanilla. El fragmento se codifica, a elección y en
 *    cualquier combinación sobre el mismo fragmento, de cuatro maneras:
 *      a) clic derecho sobre la selección (menú contextual propio),
 *      b) clic en un código de la lista de la izquierda (Alt+clic = ver sus segmentos, como siempre),
 *      c) arrastrar el texto seleccionado hasta un código de la lista,
 *      d) arrastrar un código de la lista hasta el texto (sobre el fragmento seleccionado o sobre un
 *         segmento ya codificado).
 *    Codificar varias veces el mismo fragmento añade códigos al mismo segmento (no crea duplicados).
 * 2. Clic derecho en documentos, códigos, memos y conjuntos de los paneles de la izquierda: editar,
 *    activar, memo, color, favorito, eliminar… (ya no hay botones «Editar» ocupando altura).
 */
(function() {
  'use strict';
  var JQ = window.JQ;
  var view = document.getElementById('document-view');
  var contents = document.getElementById('document-contents');
  if(!JQ || !JQ.menu || !JQ.menuAt || !view || !contents) { return; }
  var L = JQ.L, h = JQ.h, X = JQ.X, $id = JQ.$id;
  var pid = String(window.project_id);

  /* ───────────── utilidades ───────────── */
  function tagList() { return Object.keys(window.tags).map(function(k) { return window.tags[k]; }); }
  function tagById(id) { return window.tags['' + id] || null; }
  function pretty(path) { return path.split('.').join(' › '); }
  function toast(es, en, isError) { JQ.toast(L(es, en), null, !!isError); }
  function saved(msg) { if(window.jqSaved) { window.jqSaved(msg); } else { JQ.toast(msg); } }
  function docApi(path) { return '/api/project/' + pid + '/document/' + window.current_document + path; }
  function inside(node) {
    if(!node) { return false; }
    return contents.contains(node.nodeType === 3 ? node.parentNode : node);
  }
  function clean(s) { return String(s).replace(/\s+/g, ' ').trim(); }
  function waitFor(cond, ms) {
    return new Promise(function(resolve) {
      var t0 = Date.now();
      (function tick() {
        var ok = false;
        try { ok = cond(); } catch(e) { ok = false; }
        if(ok || Date.now() - t0 > ms) { resolve(ok); } else { window.setTimeout(tick, 50); }
      })();
    });
  }
  function isTyping(el) {
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
  }

  /* ───────────── el fragmento «activo» ───────────── */
  var pending = null;   // {sel: [ini, fin], text, raw, doc}
  var busy = 0;         // >0 mientras el DOM se rehace tras codificar: se ignoran los cambios de selección
  var textDrag = null;  // fragmento que se está arrastrando
  var codeDrag = null;  // código que se está arrastrando

  function readSelection() {
    var s = window.getSelection();
    if(!s || s.rangeCount === 0) { return {kind: 'none'}; }
    var r = s.getRangeAt(0);
    if(r.collapsed) { return {kind: inside(r.startContainer) ? 'caret' : 'none'}; }
    if(!inside(r.commonAncestorContainer)) { return {kind: 'outside'}; }
    var raw = r.toString();
    if(window.onlyWhitespace && raw.match(window.onlyWhitespace)) { return {kind: 'caret'}; }
    var sel = window.describeSelection();
    if(!sel) { return {kind: 'outside'}; }
    return {kind: 'range', frag: {sel: sel, raw: raw, text: clean(raw), doc: window.current_document}};
  }

  function currentFragment() {
    var r = readSelection();
    if(r.kind === 'range') { return r.frag; }
    if(pending && pending.doc === window.current_document && window.current_document !== null && window.current_document !== undefined) { return pending; }
    return null;
  }

  function setPending(p) {
    pending = p;
    document.body.classList.toggle('jq-has-sel', !!p);
    syncHint();
  }

  /* Ya no se muestra ningún cuadro con la cita arriba: el fragmento seleccionado se ve en el propio texto. */
  function syncHint() {
    var old = $id('jq-selhint');
    if(old) { old.remove(); }
  }

  document.addEventListener('selectionchange', function() {
    if(busy) { return; }
    var r = readSelection();
    if(r.kind === 'range') { setPending(r.frag); }
    else if(r.kind === 'caret') { setPending(null); }
    /* 'none' / 'outside': la selección está en otra parte (p. ej. en la lista): se conserva el fragmento */
  });

  var _loadDocument = window.loadDocument;
  window.loadDocument = function(id) { setPending(null); localHl = {}; return _loadDocument.apply(this, arguments); };

  document.addEventListener('keydown', function(e) {
    if(e.key !== 'Escape' || !pending || isTyping(e.target) || document.querySelector('.modal.show')) { return; }
    setPending(null);
    var s = window.getSelection(); if(s) { s.removeAllRanges(); }
  });

  /* ───────────── recientes ───────────── */
  var recentKey = 'jq-recent-' + pid;
  function recentIds() { return JQ.loadJSON(recentKey, []); }
  function remember(ids) {
    var cur = recentIds();
    ids.forEach(function(id) { cur = [id].concat(cur.filter(function(x) { return x !== id; })); });
    JQ.store(recentKey, JSON.stringify(cur.slice(0, 12)));
  }

  /* ───────────── el motor: codificar un fragmento, sumando códigos al mismo segmento ───────────── */
  var localHl = {};      // 'doc:ini-fin' -> {id, tags, t}  (segmentos creados hace instantes, aún sin eco del servidor)
  var chain = Promise.resolve();
  function enqueue(fn) { var p = chain.then(fn, fn); chain = p.then(null, function() {}); return p; }

  function findExisting(sel, docId) {
    var ids = Object.keys(window.highlights || {});
    for(var i = 0; i < ids.length; ++i) {
      var hl = window.highlights[ids[i]];
      if(hl.start_offset === sel[0] && hl.end_offset === sel[1]) {
        var loc = localHl[docId + ':' + sel[0] + '-' + sel[1]];
        var tags = (hl.tags || []).slice();
        if(loc && loc.id === hl.id) { loc.tags.forEach(function(t) { if(tags.indexOf(t) === -1) { tags.push(t); } }); }
        return {id: hl.id, tags: tags};
      }
    }
    var l = localHl[docId + ':' + sel[0] + '-' + sel[1]];
    if(l && Date.now() - l.t < 4000) { return {id: l.id, tags: l.tags.slice()}; }
    return null;
  }

  /* Reselecciona un fragmento por sus posiciones (en bytes UTF-8, como las guarda el servidor).
     restoreSelection() de joaqda-core.js confunde bytes con caracteres y falla con tildes. */
  function reselectOffsets(sel) {
    function find(pos, isEnd) {
      var chunks = contents.children;
      for(var c = 0; c < chunks.length; ++c) {
        var base = parseInt((chunks[c].id || '').replace('doc-offset-', ''), 10);
        if(isNaN(base)) { continue; }
        var w = document.createTreeWalker(chunks[c], NodeFilter.SHOW_TEXT, null), n, acc = base;
        while((n = w.nextNode())) {
          var len = window.lengthUTF8(n.textContent);
          if(pos < acc + len || (isEnd && pos === acc + len)) {
            var bytes = pos - acc, chars = 0, t = n.textContent;
            while(chars < t.length && bytes > 0) {
              var code = t.charCodeAt(chars);
              bytes -= code <= 0x7f ? 1 : (code <= 0x7ff ? 2 : (code >= 0xd800 && code <= 0xdbff ? 4 : 3));
              if(code >= 0xd800 && code <= 0xdbff) { chars++; }
              chars++;
            }
            return [n, Math.min(chars, t.length)];
          }
          acc += len;
        }
      }
      return null;
    }
    var a = find(sel[0], false), z = find(sel[1], true);
    if(!a || !z) { return false; }
    var r = document.createRange();
    r.setStart(a[0], a[1]); r.setEnd(z[0], z[1]);
    var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    return true;
  }

  function reselect(sel, id, finalTags) {
    return waitFor(function() {
      var hl = window.highlights && window.highlights[id];
      return hl && finalTags.every(function(t) { return (hl.tags || []).indexOf(t) !== -1; }) &&
             document.getElementsByClassName('highlight-' + id).length > 0;
    }, 2500).then(function() {
      return new Promise(function(res) { window.setTimeout(res, 40); });
    }).then(function() {
      try { reselectOffsets(sel); } catch(e) {}
    });
  }

  /* tagIds puede ir vacío: crea una «cita libre» (segmento sin códigos). */
  function applyCodes(sel, tagIds, label) {
    var docId = window.current_document;
    if(docId === null || docId === undefined) { toast('Abre un documento de texto para codificar.', 'Open a text document to code.'); return Promise.resolve(false); }
    return enqueue(function() {
      busy++;
      var release = function() { window.setTimeout(function() { busy = Math.max(0, busy - 1); }, 80); };
      return Promise.resolve(run(false)).then(function(v) { release(); return v; }, function(e) { release(); throw e; });
    });
    function run(retried) {
      var ex = findExisting(sel, docId), req, finalTags;
      if(ex) {
        var add = tagIds.filter(function(t) { return ex.tags.indexOf(t) === -1; });
        if(!add.length) {
          if(tagIds.length) { toast('Ese fragmento ya tiene «' + label + '».', 'That fragment already has “' + label + '”.'); }
          else { toast('Ya hay un incidente en ese fragmento.', 'There is already a incident on that fragment.'); }
          return false;
        }
        finalTags = ex.tags.concat(add);
        req = window.postJSON(docApi('/highlight/' + ex.id), {start_offset: sel[0], end_offset: sel[1], tags: finalTags})
          .then(function() { return {id: ex.id}; });
      } else {
        finalTags = tagIds.slice();
        req = window.postJSON(docApi('/highlight/new'), {start_offset: sel[0], end_offset: sel[1], tags: finalTags});
      }
      return req.then(function(reply) {
        var id = reply && reply.id !== undefined ? reply.id : (ex ? ex.id : null);
        localHl[docId + ':' + sel[0] + '-' + sel[1]] = {id: id, tags: finalTags.slice(), t: Date.now()};
        if(tagIds.length) {
          remember(tagIds);
          if(JQ.setLastCode) { JQ.setLastCode(tagIds); }
          saved(L('Codificado: ', 'Coded: ') + label);
        } else {
          saved(L('Cita libre creada', 'Free quote created'));
        }
        return reselect(sel, id, finalTags).then(function() { return true; });
      }, function(err) {
        if(ex && !retried && err && err.status === 404) {
          delete localHl[docId + ':' + sel[0] + '-' + sel[1]];
          return run(true);
        }
        JQ.err(L('No se pudo codificar', 'Could not code'))(err);
        return false;
      });
    }
  }

  function labelOf(ids) { return ids.map(function(i) { var t = tagById(i); return t ? t.path : i; }).join(', '); }

  function codeFragmentWith(tag, frag) {
    frag = frag || currentFragment();
    if(!frag) { toast('Selecciona primero un pasaje del texto.', 'Select a passage of text first.'); return Promise.resolve(false); }
    return applyCodes(frag.sel, [tag.id], tag.path);
  }

  function ensureTag(path) {
    var ex = tagList().filter(function(t) { return t.path === path; })[0];
    if(ex) { return Promise.resolve(ex.id); }
    return window.postJSON('/api/project/' + pid + '/tag/new', {path: path, description: ''}).then(function(r) { return r.id; });
  }

  function inVivo(frag) {
    var name = frag.text.replace(/[.]/g, '').trim().slice(0, 60);
    if(!name) { toast('Selecciona las palabras que darán nombre al código (código in vivo).', 'Select the words that will name the code (in-vivo code).'); return; }
    ensureTag(name).then(function(id) { return applyCodes(frag.sel, [id], name); },
                         JQ.err(L('No se pudo crear el código', 'Could not create the code')));
  }

  function openAssignDialog(frag) {
    var ex = findExisting(frag.sel, window.current_document);
    if(ex) { window.editHighlight.call({getAttribute: function() { return String(ex.id); }}); }
    else { window.createHighlight(frag.sel); }
  }

  function copyText(text, sel) {
    var ok = function() { toast('Copiado.', 'Copied.'); };
    var fallback = function() {
      var ta = h('textarea', {style: 'position:fixed;opacity:0', 'aria-hidden': 'true'}); ta.value = text;
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); ok(); } catch(e) { toast('No se pudo copiar.', 'Could not copy.', true); }
      ta.remove();
      if(sel) { try { reselectOffsets(sel); } catch(e) {} }
    };
    if(navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(ok, fallback); } else { fallback(); }
  }

  function segmentMemoFor(sel) {
    var ms = window.memos || {};
    return Object.keys(ms).map(function(k) { return ms[k]; }).filter(function(m) {
      var mm = X && X.data && X.data.memoMeta ? X.data.memoMeta[m.id] : null;
      return mm && mm.kind === 'inDocument' && mm.docId === window.current_document && mm.anchor &&
             mm.anchor[0] < sel[1] && mm.anchor[1] > sel[0];
    })[0] || null;
  }
  function memoOnFragment(frag) {
    var existing = segmentMemoFor(frag.sel);
    if(existing) { window.openMemo(existing); }
    else {
      window.openMemo(null, {kind: 'inDocument', docId: window.current_document, anchor: frag.sel,
        title: L('Memo: ', 'Memo: ') + frag.text.slice(0, 40), content: '«' + frag.text.slice(0, 300) + '»\n\n'});
    }
    if(window.showSideTab) { window.showSideTab('memos'); }
  }

  /* Teclas 1–9: codifican el fragmento listo con el código reciente n.º 1–9 (los mismos que muestra «Recientes») */
  document.addEventListener('keydown', function(e) {
    if(!/^[1-9]$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || isTyping(e.target) || document.querySelector('.modal.show')) { return; }
    var frag = currentFragment();
    if(!frag) { return; }
    var tag = recentIds().map(tagById).filter(Boolean)[parseInt(e.key, 10) - 1];
    if(!tag) { return; }
    e.preventDefault();
    codeFragmentWith(tag, frag);
  });

  /* ───────────── a) clic derecho sobre la selección (menú contextual propio) ───────────── */
  function selectionMenu(frag) {
    var active = JQ.activeTagIds ? JQ.activeTagIds().filter(function(i) { return tagById(i); }) : [];
    var items = [
      {label: L('Asignar códigos…', 'Assign codes…'), icon: 'fa-tags', action: function() { openAssignDialog(frag); }},
      {label: L('Codificar in vivo', 'Code in vivo'), icon: 'fa-quote-right', action: function() { inVivo(frag); }},
      {label: L('Codificación rápida (códigos activados)', 'Quick coding (activated codes)'), icon: 'fa-bolt', disabled: !active.length,
        title: active.length ? '' : L('Activa códigos con las casillas de la lista', 'Activate codes with the list checkboxes'),
        action: function() { applyCodes(frag.sel, active, labelOf(active)); }}
    ];
    var shown = {};
    var rec = recentIds().map(tagById).filter(Boolean).slice(0, 5);
    if(rec.length) {
      items.push({sep: true}, {header: L('Recientes', 'Recent')});
      rec.forEach(function(t, i) { shown[t.id] = true; items.push({label: (i + 1) + ' · ' + pretty(t.path), icon: 'fa-history', action: function() { codeFragmentWith(t, frag); }}); });
    }
    var favs = (JQ.favoriteTags ? JQ.favoriteTags() : []).filter(function(t) { return !shown[t.id]; }).slice(0, 5);
    if(favs.length) {
      items.push({sep: true}, {header: L('Categorías centrales', 'Core categories')});
      favs.forEach(function(t) { items.push({label: pretty(t.path), icon: 'fa-star', action: function() { codeFragmentWith(t, frag); }}); });
    }
    items.push({sep: true},
      {label: L('Crear cita libre', 'Create free quote'), icon: 'fa-comment-alt', action: function() { applyCodes(frag.sel, [], ''); }},
      {label: L('Memo sobre la selección…', 'Memo on the selection…'), icon: 'fa-sticky-note', action: function() { memoOnFragment(frag); }},
      {sep: true},
      {label: L('Copiar', 'Copy'), icon: 'fa-copy', action: function() { copyText(frag.raw || frag.text, frag.sel); }});
    return items;
  }

  /* clic derecho sobre un segmento ya codificado (sin texto seleccionado) */
  function segmentMenu(hl) {
    var els = document.getElementsByClassName('highlight-' + hl.id), quote = '';
    for(var i = 0; i < els.length; ++i) { quote += els[i].textContent; }
    quote = clean(quote);
    var n = (hl.tags || []).length;
    var memo = segmentMemoFor([hl.start_offset, hl.end_offset]);
    return [
      {header: n ? (n === 1 ? L('Incidente · 1 código', 'Incident · 1 code') : L('Incidente · ', 'Incident · ') + n + L(' códigos', ' codes')) : L('Cita libre', 'Free quote')},
      {label: L('Añadir o quitar códigos…', 'Add or remove codes…'), icon: 'fa-tags', action: function() { window.editHighlight.call({getAttribute: function() { return String(hl.id); }}); }},
      memo ? {label: L('Abrir memo del incidente', 'Open incident memo'), icon: 'fa-sticky-note', action: function() { window.openMemo(memo); if(window.showSideTab) { window.showSideTab('memos'); } }}
           : {label: L('Crear memo del incidente…', 'Create incident memo…'), icon: 'fa-plus', action: function() { memoOnFragment({sel: [hl.start_offset, hl.end_offset], text: quote}); }},
      {label: L('Copiar texto', 'Copy text'), icon: 'fa-copy', action: function() { copyText(quote); }},
      {sep: true},
      {label: L('Eliminar incidente', 'Delete incident'), icon: 'fa-trash-alt', danger: true, action: function() {
        var snapshot = hl;
        window.deleteURL(docApi('/highlight/' + hl.id)).then(function() {
          if(window.jqOfferUndoHighlight) { window.jqOfferUndoHighlight(snapshot); }
        }, JQ.err(L('No se pudo eliminar', 'Could not delete')));
      }}
    ];
  }

  view.addEventListener('contextmenu', function(e) {
    if(!inside(e.target)) { return; }
    var r = readSelection();
    if(r.kind === 'range') {
      e.preventDefault();
      setPending(r.frag);
      JQ.menuAt(e, selectionMenu(r.frag));
      return;
    }
    var el = e.target.closest ? e.target.closest('.highlight') : null;
    var hl = el ? window.highlights[el.getAttribute('data-highlight-id')] : null;
    if(hl) { e.preventDefault(); JQ.menuAt(e, segmentMenu(hl)); }
  });

  /* ───────────── b) clic en un código de la lista ───────────── */
  var tagsList = $id('tags-list');
  var docsList = $id('documents-list');
  var memosList = $id('memos-list');

  function rowId(li, attr, prefix) {
    var v = li.getAttribute(attr);
    if(v === null && li.id && prefix) { v = li.id.replace(prefix, ''); }
    return v === null ? NaN : parseInt(v, 10);
  }

  if(tagsList) {
    tagsList.addEventListener('click', function(e) {
      if(e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) { return; }   // Alt+clic: ver segmentos, como siempre
      var li = e.target.closest ? e.target.closest('li.jq-tag-row') : null;
      if(!li || e.target.closest('input, button')) { return; }
      var frag = currentFragment();
      if(!frag) { return; }
      var tag = tagById(rowId(li, 'data-tag-id'));
      if(!tag) { return; }
      e.preventDefault(); e.stopPropagation();
      codeFragmentWith(tag, frag);
    }, true);

    /* ───────────── c) arrastrar el texto seleccionado hasta un código ───────────── */
    function clearRows() {
      [].forEach.call(document.querySelectorAll('.jq-drop-code'), function(x) { x.classList.remove('jq-drop-code'); });
    }
    function rowFrom(e) { return e.target.closest ? e.target.closest('li.jq-tag-row') : null; }
    tagsList.addEventListener('dragover', function(e) {
      if(!textDrag) { return; }
      var li = rowFrom(e); clearRows();
      if(!li) { return; }
      e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; li.classList.add('jq-drop-code');
    });
    tagsList.addEventListener('dragleave', function(e) { if(!tagsList.contains(e.relatedTarget)) { clearRows(); } });
    tagsList.addEventListener('drop', function(e) {
      if(!textDrag) { return; }
      var li = rowFrom(e); clearRows();
      var tag = li ? tagById(rowId(li, 'data-tag-id')) : null;
      if(!tag) { return; }
      e.preventDefault();
      var frag = textDrag; textDrag = null;
      codeFragmentWith(tag, frag);
    });

    /* ───────────── d) arrastrar un código de la lista hasta el texto ───────────── */
    tagsList.addEventListener('dragstart', function(e) {
      var li = e.target.closest ? e.target.closest('li.jq-tag-row') : null;
      if(!li) { return; }
      var tag = tagById(rowId(li, 'data-tag-id'));
      if(!tag) { return; }
      codeDrag = {id: tag.id};
      try {
        e.dataTransfer.clearData();
        e.dataTransfer.setData('application/x-jq-tag', String(tag.id));
        e.dataTransfer.setData('text/plain', tag.path);
        e.dataTransfer.effectAllowed = 'copyMove';
      } catch(err) {}
      li.classList.add('is-drag');
      document.body.classList.add('jq-dragging-code');
    });
    tagsList.addEventListener('dragend', function() {
      codeDrag = null; hideDnTip();
      document.body.classList.remove('jq-dragging-code');
      [].forEach.call(tagsList.querySelectorAll('.is-drag'), function(x) { x.classList.remove('is-drag'); });
      clearDropMarks();
    });

    /* ───────────── e) arrastrar un código sobre OTRO código de la lista ─────────────
       · encima del código (parte alta de la fila)  → FUSIONAR (los segmentos pasan al otro y el primero desaparece)
       · debajo del código (parte baja de la fila)  → JERARQUÍA (pasa a ser su subcódigo, con sus propios subcódigos)
       · en el vacío de la lista                    → código principal
       Un indicador flotante (recuadro o línea con sangría + etiqueta) dice qué ocurrirá antes de soltar. */
    var dnEl = null, dnPlan = null;
    function dnTip() {
      if(!dnEl) {
        dnEl = h('div', {id: 'jq-dn', class: 'jq-dn', 'aria-hidden': 'true', hidden: true}, [h('span', {class: 'jq-dn-chip'})]);
        document.body.appendChild(dnEl);
      }
      return dnEl;
    }
    function hideDnTip() { if(dnEl) { dnEl.hidden = true; } dnPlan = null; }
    function rowOf(e) { return e.target.closest ? e.target.closest('li.jq-tag-row, li.jq-vrow') : null; }
    function destOf(li) {
      var path = li.getAttribute('data-path');
      var id = rowId(li, 'data-tag-id');
      var real = isNaN(id) ? null : tagById(id);
      return real || (path ? {id: null, path: path, virtual: true} : null);
    }
    function leafName(path) { return path.substr(path.lastIndexOf('.') + 1); }
    function planFor(e, src) {
      var li = rowOf(e);
      if(!li) {
        if(zone.contains(e.target)) {
          if(src.path.indexOf('.') < 0) { return null; }
          return {mode: 'root', src: src};
        }
        return null;
      }
      var dest = destOf(li);
      if(!dest || dest.id === src.id && !dest.virtual) { return null; }
      var r = li.getBoundingClientRect();
      var low = (e.clientY - r.top) / Math.max(1, r.height) >= 0.55;
      var inside = dest.path === src.path || dest.path.indexOf(src.path + '.') === 0;
      if(inside) { return null; }
      if(dest.virtual || low) {
        var parentOfSrc = src.path.indexOf('.') > 0 ? src.path.substr(0, src.path.lastIndexOf('.')) : '';
        if(parentOfSrc === dest.path) { return null; }
        return {mode: 'child', src: src, dest: dest, li: li};
      }
      return {mode: 'merge', src: src, dest: dest, li: li};
    }
    function showPlan(plan) {
      var el = dnTip(), chip = el.firstChild;
      if(!plan) { hideDnTip(); return; }
      dnPlan = plan;
      el.hidden = false; el.className = 'jq-dn is-' + plan.mode;
      var box = tagsList.getBoundingClientRect();
      if(plan.mode === 'root') {
        el.style.left = (box.left + 6) + 'px'; el.style.width = (box.width - 12) + 'px';
        el.style.top = (Math.min(box.bottom, window.innerHeight) - 8) + 'px'; el.style.height = '3px';
        chip.textContent = L('Código principal', 'Top-level code');
        return;
      }
      var r = plan.li.getBoundingClientRect();
      if(plan.mode === 'merge') {
        el.style.left = r.left + 'px'; el.style.width = r.width + 'px';
        el.style.top = r.top + 'px'; el.style.height = r.height + 'px';
        chip.textContent = L('Fusionar con ', 'Merge into ') + leafName(plan.dest.path);
      } else {
        var name = plan.li.querySelector('.jq-tag-name');
        var x0 = (name ? name.getBoundingClientRect().left : r.left + 24) + 14;
        el.style.left = x0 + 'px'; el.style.width = Math.max(40, r.right - x0 - 6) + 'px';
        el.style.top = (r.bottom - 2) + 'px'; el.style.height = '3px';
        chip.textContent = L('Subcódigo de ', 'Sub-code of ') + leafName(plan.dest.path);
      }
    }
    var zone = tagsList.parentNode || tagsList;      /* también el espacio vacío bajo la lista cuenta como «código principal» */
    zone.addEventListener('dragover', function(e) {
      if(!codeDrag) { return; }
      var src = tagById(codeDrag.id); if(!src) { return; }
      var plan = planFor(e, src);
      if(!plan) { hideDnTip(); try { e.dataTransfer.dropEffect = 'none'; } catch(err) {} return; }
      e.preventDefault();
      try { e.dataTransfer.dropEffect = 'move'; } catch(err) {}
      showPlan(plan);
    });
    zone.addEventListener('dragleave', function(e) { if(codeDrag && !zone.contains(e.relatedTarget)) { hideDnTip(); } });
    zone.addEventListener('drop', function(e) {
      if(!codeDrag) { return; }
      var src = tagById(codeDrag.id); if(!src) { return; }
      var plan = planFor(e, src); hideDnTip();
      if(!plan) { return; }
      e.preventDefault(); e.stopPropagation();
      codeDrag = null; document.body.classList.remove('jq-dragging-code');
      performPlan(src, plan);
    });

    function performPlan(src, plan) {
      var fail = JQ.err(L('No se pudo mover', 'Could not move'));
      if(plan.mode === 'merge') {
        JQ.confirm(L('Fusionar códigos', 'Merge codes'),
          L('«', '“') + leafName(src.path) + L('» se une a «', '” joins “') + leafName(plan.dest.path) + L('». Sus incidentes pasan al segundo.', '”. Its incidents move to the second.'),
          L('Fusionar', 'Merge'), function() {
            return window.postJSON('/api/project/' + pid + '/tag/merge', {src: src.id, dest: plan.dest.id}).then(function() { return true; }, JQ.err(L('No se pudo fusionar', 'Could not merge')));
          });
      } else if(JQ.moveTag) {
        JQ.moveTag(src, plan.mode === 'root' ? null : plan.dest).then(function() {
          saved(plan.mode === 'root' ? L('Ahora es un código principal', 'Now a top-level code') : L('Ahora es subcódigo de «', 'Now a sub-code of “') + leafName(plan.dest.path) + L('»', '”'));
        }, fail);
      }
    }
    /* Mismo mecanismo para el arrastre con el dedo (navegadores táctiles, sin arrastrar-y-soltar nativo). */
    JQ.codeDnD = {
      start: function(tagId) { codeDrag = {id: tagId}; document.body.classList.add('jq-dragging-code'); },
      over: function(target, x, y) {
        var src = codeDrag && tagById(codeDrag.id); if(!src) { return null; }
        var plan = planFor({target: target, clientX: x, clientY: y}, src);
        showPlan(plan); return plan;
      },
      drop: function(target, x, y) {
        var src = codeDrag && tagById(codeDrag.id); var id = codeDrag && codeDrag.id;
        hideDnTip(); document.body.classList.remove('jq-dragging-code');
        if(!src) { codeDrag = null; return; }
        var plan = planFor({target: target, clientX: x, clientY: y}, src);
        if(plan) { codeDrag = null; performPlan(src, plan); return 'tags'; }
        if(scroller.contains(target)) {
          codeDrag = null;
          var t = dropTarget({target: target, clientX: x, clientY: y});
          if(!t) { toast('Selecciona primero un fragmento (o suelta el código sobre un incidente ya codificado).', 'Select a fragment first (or drop the code on an already coded incident).'); return 'text'; }
          applyCodes(t.sel, [id], src.path); return 'text';
        }
        codeDrag = null; return null;
      },
      cancel: function() { codeDrag = null; hideDnTip(); clearDropMarks(); document.body.classList.remove('jq-dragging-code'); },
      mark: function(target) {
        clearDropMarks();
        var el = !currentFragment() && target && target.closest ? target.closest('[data-highlight-id]') : null;
        if(el) { [].forEach.call(document.querySelectorAll('[data-highlight-id="' + el.getAttribute('data-highlight-id') + '"]'), function(x) { x.classList.add('jq-drop'); }); }
      }
    };

    var markRow = function(li) {
      if(li.getAttribute('draggable') !== 'true' && li.classList.contains('jq-tag-row')) { li.setAttribute('draggable', 'true'); }
    };
    var markAll = function() { [].forEach.call(tagsList.querySelectorAll('li.jq-tag-row'), markRow); };
    markAll();
    new MutationObserver(markAll).observe(tagsList, {childList: true});
  }

  view.addEventListener('dragstart', function() {
    var r = readSelection();
    if(r.kind === 'range') { textDrag = r.frag; document.body.classList.add('jq-dragging-text'); }
  }, true);
  view.addEventListener('dragend', function() { textDrag = null; document.body.classList.remove('jq-dragging-text'); });
  document.addEventListener('dragend', function() { textDrag = null; document.body.classList.remove('jq-dragging-text'); });

  function clearDropMarks() {
    [].forEach.call(document.querySelectorAll('.jq-drop'), function(x) { x.classList.remove('jq-drop'); });
  }
  function offsetAtPoint(x, y) {
    var node = null, off = 0;
    if(document.caretPositionFromPoint) {
      var p = document.caretPositionFromPoint(x, y);
      if(p) { node = p.offsetNode; off = p.offset; }
    } else if(document.caretRangeFromPoint) {
      var r = document.caretRangeFromPoint(x, y);
      if(r) { node = r.startContainer; off = r.startOffset; }
    }
    if(!node || node.nodeType !== 3 || !inside(node)) { return null; }
    try { return window.describePos(node, off); } catch(err) { return null; }
  }
  /* Si hay un fragmento seleccionado, el código se aplica SOLO a ese fragmento, caiga donde caiga.
     Solo si no hay selección se usa el segmento ya codificado que esté bajo el cursor. */
  function dropTarget(e) {
    var frag = currentFragment();
    if(frag) { return {sel: frag.sel, what: 'fragment'}; }
    var el = e.target.closest ? e.target.closest('[data-highlight-id]') : null;
    var hl = el ? window.highlights[el.getAttribute('data-highlight-id')] : null;
    if(hl) { return {sel: [hl.start_offset, hl.end_offset], what: 'segment', id: hl.id}; }
    return null;
  }

  var scroller = $id('jq-reader-scroll') || view;
  scroller.addEventListener('dragover', function(e) {
    if(!codeDrag) { return; }
    clearDropMarks();
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
    var el = !currentFragment() && e.target.closest ? e.target.closest('[data-highlight-id]') : null;
    if(el) {
      var id = el.getAttribute('data-highlight-id');
      [].forEach.call(document.querySelectorAll('[data-highlight-id="' + id + '"]'), function(x) { x.classList.add('jq-drop'); });
    }
  });
  scroller.addEventListener('dragleave', function(e) { if(!scroller.contains(e.relatedTarget)) { clearDropMarks(); } });
  scroller.addEventListener('drop', function(e) {
    if(!codeDrag) { return; }
    e.preventDefault(); clearDropMarks();
    var tag = tagById(codeDrag.id); codeDrag = null;
    if(!tag) { return; }
    var target = dropTarget(e);
    if(!target) { toast('Selecciona primero un fragmento (o suelta el código sobre un incidente ya codificado).', 'Select a fragment first (or drop the code on an already coded incident).'); return; }
    applyCodes(target.sel, [tag.id], tag.path);
  });

  /* ───────────── menús de clic derecho en los paneles de la izquierda ───────────── */
  function docMemo(id) {
    var d = window.documents['' + id];
    var existing = Object.keys(window.memos || {}).map(function(k) { return window.memos[k]; }).filter(function(m) {
      return m.document_id === id && JQ.memoKind && JQ.memoKind(m) === 'document';
    })[0];
    if(existing) { window.openMemo(existing); }
    else { window.openMemo(null, {kind: 'document', docId: id, title: L('Memo: ', 'Memo: ') + (d ? d.name : '')}); }
    if(window.showSideTab) { window.showSideTab('memos'); }
  }
  function tagMemo(tag) {
    var existing = Object.keys(window.memos || {}).map(function(k) { return window.memos[k]; }).filter(function(m) { return m.tag_id === tag.id; })[0];
    if(existing) { window.openMemo(existing); }
    else { window.openMemo(null, {kind: 'code', tagId: tag.id, title: L('Memo: ', 'Memo: ') + tag.path}); }
    if(window.showSideTab) { window.showSideTab('memos'); }
  }
  function isActive(kind, id) {
    var cb = document.querySelector('input.jq-act[data-kind="' + kind + '"][data-id="' + id + '"]');
    return !!(cb && cb.checked);
  }
  function fakeAnchor(e) {
    return {getBoundingClientRect: function() { return {left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY, width: 0, height: 0}; }};
  }

  function docMenu(id, e) {
    var d = window.documents['' + id];
    if(!d) { return []; }
    var li = document.getElementById('document-link-' + id);
    var on = isActive('docs', id);
    var items = [
      {header: d.name},
      {label: L('Abrir documento', 'Open document'), icon: 'fa-folder-open', action: function() { var a = li && li.querySelector('.document-link-a'); if(a) { a.click(); } }},
      {label: on ? L('Desactivar', 'Deactivate') : L('Activar', 'Activate'), icon: on ? 'fa-square' : 'fa-check-square', action: function() { JQ.setActive('docs', id, !on); }},
      {label: L('Memo del documento…', 'Document memo…'), icon: 'fa-sticky-note', action: function() { docMemo(id); }}
    ];
    var sets = JQ.sets ? JQ.sets.list('doc') : [];
    if(sets.length) {
      items.push({sep: true}, {header: L('Añadir a muestra o familia', 'Add to sample or family')});
      sets.forEach(function(s) {
        var member = JQ.sets.members('doc', s).indexOf(id) !== -1;
        items.push({label: s.name, icon: member ? 'fa-check' : 'fa-folder', disabled: member, action: function() { JQ.setMembers('doc', s.id, [id], true); }});
      });
    }
    items.push({sep: true},
      {label: L('Editar documento…', 'Edit document…'), icon: 'fa-pen', action: function() { window.editDocument(id); }},
      {label: L('Eliminar documento…', 'Delete document…'), icon: 'fa-trash-alt', danger: true, action: function() {
        JQ.confirm(L('Eliminar documento', 'Delete document'),
          L('Se eliminará «', 'This will delete “') + d.name + L('» junto con todos sus incidentes codificados.', '” together with all its coded incidents.'),
          L('Eliminar', 'Delete'), function() {
            return window.deleteURL('/api/project/' + pid + '/document/' + id).then(function() { return true; },
              JQ.err(L('No se pudo eliminar el documento', 'Could not delete the document')));
          }, true);
      }});
    return items;
  }

  function tagMenu(id, e) {
    var tag = tagById(id);
    if(!tag) { return []; }
    var on = isActive('tags', id);
    var fav = !!(X && X.data && X.data.favorites.indexOf(id) !== -1);
    var frag = currentFragment();
    var items = [{header: pretty(tag.path)}];
    if(frag) {
      items.push({label: L('Codificar el fragmento con este código', 'Code the fragment with this code'), icon: 'fa-plus-circle', action: function() { codeFragmentWith(tag, frag); }});
    }
    items.push(
      {label: L('Ver incidentes de este código', 'Show this code’s incidents'), icon: 'fa-quote-right', action: function() {
        var a = document.getElementById('tag-link-' + id);
        if(window.history && window.history.pushState) { window.history.pushState({tag_path: tag.path}, 'Tag ' + tag.path, a ? a.getAttribute('href') : window.location.href); }
        window.loadTag(tag.path);
      }},
      {label: on ? L('Desactivar', 'Deactivate') : L('Activar', 'Activate'), icon: on ? 'fa-square' : 'fa-check-square', action: function() { JQ.setActive('tags', id, !on); }},
      {label: fav ? L('Quitar de categorías centrales', 'Remove from core categories') : L('Marcar como categoría central', 'Mark as core category'), icon: 'fa-star', action: function() { JQ.toggleFavorite(id); }},
      {sep: true},
      {label: L('Nuevo subcódigo…', 'New sub-code…'), icon: 'fa-level-down-alt', action: function() {
        window.createTag(tag.path + '.');
      }},
      {label: L('Renombrar, editar o fusionar…', 'Rename, edit or merge…'), icon: 'fa-pen', action: function() { window.editTag(id); }},
      {label: L('Cambiar color…', 'Change colour…'), icon: 'fa-palette', action: function() { if(JQ.colorPopover) { JQ.colorPopover(fakeAnchor(e), tag); } else { window.editTag(id); } }},
      {label: L('Memo del código…', 'Code memo…'), icon: 'fa-sticky-note', action: function() { tagMemo(tag); }},
      {sep: true},
      {label: L('Eliminar código…', 'Delete code…'), icon: 'fa-trash-alt', danger: true, action: function() {
        var n = tag.count || 0;
        JQ.confirm(L('Eliminar código', 'Delete code'),
          L('Se eliminará «', 'This will delete “') + tag.path + '»' + (n ? L('. Se quitará de ' + n + ' incidente(s); el texto codificado se conserva.', '. It will be removed from ' + n + ' incident(s); the coded text stays.') : '.'),
          L('Eliminar', 'Delete'), function() {
            return window.deleteURL('/api/project/' + pid + '/tag/' + id).then(function() { return true; },
              JQ.err(L('No se pudo eliminar el código', 'Could not delete the code')));
          }, true);
      }});
    return items;
  }

  function memoMenu(memo) {
    return [
      {header: memo.title || L('Memo', 'Memo')},
      {label: L('Abrir memo', 'Open memo'), icon: 'fa-folder-open', action: function() { window.openMemo(memo); }},
      {sep: true},
      {label: L('Eliminar memo…', 'Delete memo…'), icon: 'fa-trash-alt', danger: true, action: function() {
        JQ.confirm(L('Eliminar memo', 'Delete memo'), L('Se eliminará el memo «', 'This will delete the memo “') + (memo.title || '') + '».', L('Eliminar', 'Delete'), function() {
          return window.deleteURL('/api/project/' + pid + '/memo/' + memo.id).then(function() {
            delete window.memos[memo.id];
            if(window.current_memo === memo.id) { window.current_memo = null; }
            var cleanup = (X && X.data && (X.data.memoMeta[memo.id] || X.data.projectMemo === memo.id)) ? X.update(function(dd) {
              delete dd.memoMeta[memo.id]; if(dd.projectMemo === memo.id) { dd.projectMemo = null; }
            }) : Promise.resolve();
            return cleanup.then(function() { window.renderMemosList(); return true; });
          }, JQ.err(L('No se pudo eliminar el memo', 'Could not delete the memo')));
        }, true);
      }}
    ];
  }

  function bind(list, rowSel, build) {
    if(!list) { return; }
    list.addEventListener('contextmenu', function(e) {
      var li = e.target.closest ? e.target.closest(rowSel) : null;
      if(!li) { return; }
      var items = build(li, e);
      if(!items || !items.length) { return; }
      e.preventDefault();
      JQ.menuAt(e, items);
    });
  }
  bind(docsList, 'li.document-link', function(li, e) { return docMenu(rowId(li, 'data-document-id', 'document-link-'), e); });
  bind(tagsList, 'li.jq-tag-row', function(li, e) { return tagMenu(rowId(li, 'data-tag-id'), e); });
  bind(memosList, 'li.memo-item', function(li) {
    var memo = window.memos && window.memos[rowId(li, 'data-memo-id')];
    return memo ? memoMenu(memo) : [];
  });

  JQ.quick = {applyCodes: applyCodes, currentFragment: currentFragment, selectionMenu: selectionMenu};
})();
