(function() {
  'use strict';
  var JQ = window.JQ;
  if(!JQ || !document.getElementById('document-view')) { return; }
  var L = JQ.L, h = JQ.h, X = JQ.X;

  var sideKey = 'jq-margin-side-' + window.project_id;
  var side = JQ.loadJSON(sideKey, 'right') === 'left' ? 'left' : 'right';
  var filterTag = null;
  var focusHl = null;
  var focusTag = null;
  var dragging = null;

  var view = JQ.$id('document-view');
  var scroll = JQ.$id('jq-reader-scroll');
  var row = h('div', {class: 'jq-sheet-row'});
  var gutter = h('aside', {class: 'jq-margin', id: 'jq-margin', 'aria-label': L('Códigos del documento', 'Document codes')});
  view.parentNode.insertBefore(row, view);
  row.appendChild(view);
  row.appendChild(gutter);

  function pid() { return String(window.project_id); }
  function hasDoc() { return window.current_document !== null && window.current_document !== undefined; }

  function tagColor(t) { return window.jqTagColor ? window.jqTagColor(t) : '#5B6270'; }
  function sortedTags(hl) {
    return (hl.tags || []).map(function(i) { return window.tags['' + i]; }).filter(Boolean)
      .sort(function(a, b) { return a.path < b.path ? -1 : a.path > b.path ? 1 : 0; });
  }
  function memoMeta(m) { return X && X.data && X.data.memoMeta ? X.data.memoMeta[m.id] : null; }
  function tagMemo(tag) {
    var ms = window.memos || {};
    return Object.keys(ms).map(function(k) { return ms[k]; }).filter(function(m) { return m.tag_id === tag.id; })[0] || null;
  }
  function segmentMemo(hl) {
    var ms = window.memos || {};
    return Object.keys(ms).map(function(k) { return ms[k]; }).filter(function(m) {
      var mm = memoMeta(m);
      return mm && mm.kind === 'inDocument' && mm.docId === window.current_document && mm.anchor &&
             mm.anchor[0] < hl.end_offset && mm.anchor[1] > hl.start_offset;
    })[0] || null;
  }
  function hlElements(id) { return document.getElementsByClassName('highlight-' + id); }
  function updateUrl(hl) { return '/api/project/' + window.project_id + '/document/' + window.current_document + '/highlight/' + hl.id; }
  function postTags(hl, ids) {
    return window.postJSON(updateUrl(hl), {start_offset: hl.start_offset, end_offset: hl.end_offset, tags: ids});
  }

  var pending = false;
  function schedule() {
    if(pending) { return; }
    pending = true;
    window.requestAnimationFrame(function() { pending = false; render(); });
  }
  JQ.renderMargin = schedule;

  function pathParts(path) { return path.split('.'); }

  function rowFor(hl, tag) {
    var parts = pathParts(tag.path), leaf = parts.pop();
    var color = tagColor(tag);
    var memoT = tagMemo(tag), memoS = segmentMemo(hl);
    var full = parts.concat(leaf).join(' › ');
    var on = focusHl === String(hl.id) && focusTag === tag.id;
    var line = h('div', {
      class: 'jq-cc' + (on ? ' is-active' : ''),
      role: 'button', tabindex: '0', draggable: 'true',
      'data-highlight-id': String(hl.id), 'data-tag-id': String(tag.id),
      'aria-pressed': on ? 'true' : 'false',
      'aria-label': L('Código ', 'Code ') + full + L(', incidente ', ', incident ') + hl.id,
      title: full + '\n' + L('Clic: resaltar · Clic derecho: opciones · Arrastrar sobre otro incidente: copiar (Alt: mover)',
                              'Click: highlight · Right-click: options · Drag onto another incident: copy (Alt: move)'),
      style: '--hl:' + color
    }, [
      h('span', {class: 'jq-cc-text'}, [
        h('span', {class: 'jq-cc-name', text: leaf}),
        parts.length ? h('span', {class: 'jq-cc-path', text: parts.join(' › ')}) : null
      ]),
      (memoT || memoS) ? h('button', {type: 'button', class: 'jq-cc-btn jq-cc-memo', 'aria-label': L('Abrir memo', 'Open memo'),
        title: memoS && memoT ? L('Hay memo del incidente y del código', 'There is an incident memo and a code memo') : (memoS ? L('Memo del incidente', 'Incident memo') : L('Memo del código', 'Code memo')),
        onclick: function(e) {
          e.stopPropagation();
          if(memoS && memoT) { openMenu(line, hl, tag, true); } else { openMemo(memoS || memoT); }
        }}, h('i', {class: 'fas fa-sticky-note', 'aria-hidden': 'true'})) : null,
      h('button', {type: 'button', class: 'jq-cc-btn jq-cc-more', 'aria-haspopup': 'true', 'aria-label': L('Opciones del código', 'Code options'),
        'data-jq-menu': '1', tabindex: '-1',
        onclick: function(e) { e.stopPropagation(); openMenu(line, hl, tag); }}, h('i', {class: 'fas fa-ellipsis-h', 'aria-hidden': 'true'}))
    ]);
    line.addEventListener('click', function() { toggleFocus(hl.id, tag.id); });
    line.addEventListener('keydown', function(e) {
      if(e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleFocus(hl.id, tag.id); }
      else if(e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); openMenu(line, hl, tag); }
      else if(e.key === 'Delete') { e.preventDefault(); removeFrom(hl, tag); }
      else if(e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        var all = [].slice.call(gutter.querySelectorAll('.jq-cc')), i = all.indexOf(line);
        var next = all[i + (e.key === 'ArrowDown' ? 1 : -1)];
        if(next) { next.focus(); }
      }
    });
    line.addEventListener('contextmenu', function(e) { e.preventDefault(); openMenu(line, hl, tag, false, e); });
    line.addEventListener('dragstart', function(e) {
      dragging = {hl: String(hl.id), tag: tag.id};
      line.classList.add('is-drag'); gutter.classList.add('is-dragging');
      e.dataTransfer.effectAllowed = 'copyMove';
      try { e.dataTransfer.setData('text/plain', full); } catch(err) {   }
    });
    line.addEventListener('dragend', function() { dragging = null; line.classList.remove('is-drag'); gutter.classList.remove('is-dragging'); clearDrop(); });
    return line;
  }

  function noteFor(seg) {
    var hl = seg.hl, n = seg.tags.length;
    return h('div', {
      class: 'jq-seg' + (focusHl === String(hl.id) ? ' is-active' : ''), role: 'group',
      'data-highlight-id': String(hl.id), 'data-count': String(n),
      'aria-label': L('Incidente ' + hl.id + ': ' + n + (n === 1 ? ' código' : ' códigos'), 'Incident ' + hl.id + ': ' + n + (n === 1 ? ' code' : ' codes')),
      style: '--hl:' + tagColor(seg.tags[0])
    }, seg.tags.map(function(t) { return rowFor(hl, t); }));
  }

  function render() {
    var show = hasDoc();
    row.classList.toggle('has-margin', show);
    row.setAttribute('data-side', side);
    gutter.hidden = !show;
    gutter.innerHTML = ''; gutter.style.minHeight = '';
    if(!show) { syncBar(); return; }

    var vTop = view.getBoundingClientRect().top;
    var segs = [];
    Object.keys(window.highlights || {}).forEach(function(id) {
      var hl = window.highlights[id], els = hlElements(id);
      if(!els.length) { return; }
      var tags = sortedTags(hl).filter(function(t) { return filterTag === null || t.id === filterTag; });
      if(!tags.length) { return; }
      var top = Infinity, bottom = -Infinity;
      for(var i = 0; i < els.length; ++i) {
        var rs = els[i].getClientRects();
        for(var j = 0; j < rs.length; ++j) { top = Math.min(top, rs[j].top); bottom = Math.max(bottom, rs[j].bottom); }
      }
      if(top === Infinity) { return; }
      segs.push({hl: hl, tags: tags, top: top - vTop, bottom: bottom - vTop, lane: 0});
    });
    segs.sort(function(a, b) { return a.top - b.top || a.hl.start_offset - b.hl.start_offset; });

    /* Sin corchetes ni líneas: cada etiqueta se coloca a la altura de su fragmento y, si choca con la anterior, baja. */
    var nodes = segs.map(function(s) {
      var n = noteFor(s); n.style.top = '0px'; gutter.appendChild(n); return n;
    });
    var cursor = -Infinity, gap = 4, maxBottom = 0;
    segs.forEach(function(s, k) {
      var note = nodes[k], hh = note.offsetHeight;
      var y = Math.max(s.top, cursor + gap);
      note.style.top = y + 'px';
      cursor = y + hh;
      maxBottom = Math.max(maxBottom, cursor, s.bottom);
    });
    gutter.style.minHeight = maxBottom + 'px';
    applyMarks();
    syncBar();
  }

  function applyMarks() {
    view.classList.toggle('jq-has-focus', focusHl !== null);
    Object.keys(window.highlights || {}).forEach(function(id) {
      var hl = window.highlights[id], els = hlElements(id);
      var off = filterTag !== null && (hl.tags || []).indexOf(filterTag) === -1;
      for(var i = 0; i < els.length; ++i) {
        els[i].classList.toggle('jq-focus', focusHl === String(id));
        els[i].classList.toggle('jq-off', off);
      }
    });
  }
  function toggleFocus(hlId, tagId) {
    hlId = String(hlId);
    if(focusHl === hlId && focusTag === tagId) { focusHl = focusTag = null; }
    else {
      focusHl = hlId; focusTag = tagId;
      var els = hlElements(hlId);
      if(els.length) {
        var r = els[0].getBoundingClientRect(), s = scroll.getBoundingClientRect();
        if(r.top < s.top + 40 || r.bottom > s.bottom - 40) { els[0].scrollIntoView({block: 'center', behavior: 'smooth'}); }
      }
    }
    schedule();
  }
  function setFilter(tagId) {
    filterTag = tagId === filterTag ? null : tagId;
    if(filterTag !== null) { focusHl = focusTag = null; }
    schedule();
  }
  document.addEventListener('keydown', function(e) {
    if(e.key !== 'Escape' || document.querySelector('.modal.show, .jq-menu')) { return; }
    if(focusHl !== null) { focusHl = focusTag = null; schedule(); }
    else if(filterTag !== null) { filterTag = null; schedule(); }
  });

  function linked(id, on) {
    var els = hlElements(id);
    for(var i = 0; i < els.length; ++i) { els[i].classList.toggle('jq-hover', on); }
    [].forEach.call(gutter.querySelectorAll('[data-highlight-id="' + id + '"]'), function(c) { c.classList.toggle('is-linked', on); });
  }
  gutter.addEventListener('mouseover', function(e) { var c = e.target.closest('[data-highlight-id]'); if(c) { linked(c.getAttribute('data-highlight-id'), true); } });
  gutter.addEventListener('mouseout', function(e) { var c = e.target.closest('[data-highlight-id]'); if(c) { linked(c.getAttribute('data-highlight-id'), false); } });
  view.addEventListener('mouseover', function(e) { var c = e.target.closest('.highlight'); if(c) { linked(c.getAttribute('data-highlight-id'), true); } });
  view.addEventListener('mouseout', function(e) { var c = e.target.closest('.highlight'); if(c) { linked(c.getAttribute('data-highlight-id'), false); } });

  function openMemo(m) {
    if(!m) { return; }
    window.openMemo(m);
    if(window.showSideTab) { window.showSideTab('memos'); }
  }
  function newTagMemo(tag) {
    window.openMemo(null, {kind: 'code', tagId: tag.id, title: L('Memo: ', 'Memo: ') + tag.path});
    if(window.showSideTab) { window.showSideTab('memos'); }
  }

  function removeFrom(hl, tag) {
    var rest = (hl.tags || []).filter(function(i) { return i !== tag.id; });
    var done = function() { return true; };
    if(!rest.length) {
      JQ.confirm(L('Quitar código', 'Remove code'),
        L('«' + tag.path + '» es el único código de este incidente: se eliminará la codificación (el texto no cambia).',
          '“' + tag.path + '” is the only code on this incident: the coding will be deleted (the text is unchanged).'),
        L('Quitar', 'Remove'), function() {
          return window.deleteURL(updateUrl(hl)).then(done, JQ.err(L('No se pudo quitar el código', 'Could not remove the code')));
        }, true);
      return;
    }
    postTags(hl, rest).catch(JQ.err(L('No se pudo quitar el código', 'Could not remove the code')));
  }

  var POP_COLORS = ['#345284', '#955545', '#6C4C02', '#097689', '#8A235E', '#049675', '#597417', '#916CB9'];
  function recolorAll() {
    Object.keys(window.highlights || {}).forEach(function(id) {
      var ts = sortedTags(window.highlights[id]), els = hlElements(id);
      for(var i = 0; i < els.length; ++i) { els[i].style.setProperty('--hl', ts.length ? tagColor(ts[0]) : '#9CA2AE'); }
    });
  }
  function colorPopover(anchor, tag) {
    closePop();
    var cur = tagColor(tag);
    function set(c) {
      window.jqColorOverrides[tag.id] = c;
      JQ.store(window.jqColorKey, JSON.stringify(window.jqColorOverrides));
      recolorAll(); if(window.updateTagsList) { window.updateTagsList(); }
      schedule(); closePop();
    }
    var pop = h('div', {class: 'jq-mg-pop', role: 'dialog', 'aria-label': L('Color del código', 'Code colour')}, [
      h('div', {class: 'jq-mg-pop-title', text: tag.path}),
      h('div', {class: 'jq-mg-swatches'}, POP_COLORS.map(function(c) {
        return h('button', {type: 'button', style: 'background:' + c, 'aria-label': c, 'aria-pressed': c.toLowerCase() === cur.toLowerCase() ? 'true' : 'false', onclick: function() { set(c); }});
      })),
      h('label', {class: 'jq-mg-custom'}, [L('Otro color ', 'Other colour '),
        h('input', {type: 'color', value: /^#[0-9a-f]{6}$/i.test(cur) ? cur : '#5B6270', onchange: function(e) { set(e.target.value); }})])
    ]);
    document.body.appendChild(pop);
    var r = anchor.getBoundingClientRect();
    pop.style.top = Math.min(r.bottom + 4, window.innerHeight - pop.offsetHeight - 8) + 'px';
    pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8)) + 'px';
    var first = pop.querySelector('button'); if(first) { first.focus(); }
    popEl = pop;
  }
  JQ.colorPopover = colorPopover;
  var popEl = null;
  function closePop() { if(popEl) { popEl.remove(); popEl = null; } }
  document.addEventListener('mousedown', function(e) { if(popEl && !popEl.contains(e.target)) { closePop(); } });
  document.addEventListener('keydown', function(e) { if(e.key === 'Escape') { closePop(); } });

  function newSegmentMemo(hl) {
    var els = hlElements(hl.id), quote = '';
    for(var i = 0; i < els.length; ++i) { quote += els[i].textContent; }
    quote = quote.replace(/\s+/g, ' ').trim();
    window.openMemo(null, {kind: 'inDocument', docId: window.current_document, anchor: [hl.start_offset, hl.end_offset],
      title: L('Memo: ', 'Memo: ') + quote.slice(0, 40), content: '«' + quote.slice(0, 300) + '»\n\n'});
    if(window.showSideTab) { window.showSideTab('memos'); }
  }

  function copySegment(hl) {
    var els = hlElements(hl.id), quote = '';
    for(var i = 0; i < els.length; ++i) { quote += els[i].textContent; }
    quote = quote.replace(/\s+/g, ' ').trim();
    var doc = window.documents && window.documents['' + window.current_document];
    var codes = sortedTags(hl).map(function(t) { return t.path.split('.').join(' › '); }).join('; ');
    var text = '«' + quote + '»\n— ' + (doc ? doc.name + ', ' : '') + L('posición ', 'position ') + hl.start_offset + '–' + hl.end_offset +
      '\n' + L('Códigos: ', 'Codes: ') + codes;
    var ok = function() { JQ.toast(L('Fragmento copiado con sus datos de fuente.', 'Incident copied with its source data.')); };
    var fallback = function() {
      var ta = h('textarea', {style: 'position:fixed;opacity:0', 'aria-hidden': 'true'}); ta.value = text;
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); ok(); } catch(e) { JQ.toast(L('No se pudo copiar.', 'Could not copy.'), null, true); }
      ta.remove();
    };
    if(navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(ok, fallback); } else { fallback(); }
  }

  function openMenu(chip, hl, tag, memosOnly, ev) {
    var memoT = tagMemo(tag), memoS = segmentMemo(hl);
    var items = [{header: L('Código: ', 'Code: ') + tag.path.split('.').join(' › ')}];
    if(!memosOnly) {

      items.push({label: L('Resaltar el incidente', 'Highlight the incident'), icon: 'fa-highlighter', action: function() { toggleFocus(hl.id, tag.id); }});
      items.push({label: filterTag === tag.id ? L('Quitar el filtro', 'Clear the filter') : L('Mostrar solo este código aquí', 'Show only this code here'),
                  icon: 'fa-filter', action: function() { setFilter(tag.id); }});
      items.push({label: L('Mostrar citas del código', 'Show quotes of the code'), icon: 'fa-quote-right',
                  action: function() { JQ.retrieve({tagIds: [tag.id], docIds: []}); }});
      items.push({sep: true});
    }

    items.push(memoS ? {label: L('Abrir memo del incidente', 'Open incident memo'), icon: 'fa-sticky-note', action: function() { openMemo(memoS); }}
                     : {label: L('Crear memo del incidente…', 'Create incident memo…'), icon: 'fa-plus', action: function() { newSegmentMemo(hl); }});
    items.push(memoT ? {label: L('Abrir memo del código', 'Open code memo'), icon: 'fa-sticky-note', action: function() { openMemo(memoT); }}
                     : {label: L('Crear memo del código…', 'Create code memo…'), icon: 'fa-plus', action: function() { newTagMemo(tag); }});
    if(!memosOnly) {
      items.push({sep: true});

      items.push({label: L('Copiar incidente con datos de fuente', 'Copy incident with source data'), icon: 'fa-copy', action: function() { copySegment(hl); }});
      items.push({label: L('Editar los códigos del incidente…', 'Edit the incident’s codes…'), icon: 'fa-pen', action: function() { window.editHighlight.call(chip); }});
      items.push({label: L('Renombrar o editar el código…', 'Rename or edit the code…'), icon: 'fa-i-cursor', action: function() { window.editTag(tag.id); }});
      items.push({label: L('Cambiar color del código…', 'Change code colour…'), icon: 'fa-palette', action: function() { colorPopover(chip, tag); }});
      items.push({sep: true});

      items.push({label: L('Quitar este código del incidente', 'Remove this code from the incident'), icon: 'fa-times', danger: true, action: function() { removeFrom(hl, tag); }});
    }
    if(ev) {
      var fake = {getBoundingClientRect: function() { return {left: ev.clientX, bottom: ev.clientY, top: ev.clientY, right: ev.clientX}; }};
      JQ.menu(fake, items);
    } else { JQ.menu(chip.querySelector('.jq-cc-more') || chip, items); }
  }

  function dropTarget(e) {
    var el = e.target.closest ? e.target.closest('.jq-seg, .highlight') : null;
    if(!el || !dragging) { return null; }
    var id = el.getAttribute('data-highlight-id');
    return id && id !== dragging.hl ? {el: el, id: id} : null;
  }
  function clearDrop() { [].forEach.call(document.querySelectorAll('.jq-drop'), function(x) { x.classList.remove('jq-drop'); }); }
  document.addEventListener('dragover', function(e) {
    var t = dropTarget(e); clearDrop();
    if(!t) { return; }
    e.preventDefault(); e.dataTransfer.dropEffect = e.altKey ? 'move' : 'copy';
    t.el.classList.add('jq-drop');
    [].forEach.call(document.querySelectorAll('[data-highlight-id="' + t.id + '"]'), function(x) { x.classList.add('jq-drop'); });
  });
  document.addEventListener('drop', function(e) {
    var t = dropTarget(e); clearDrop();
    if(!t) { return; }
    e.preventDefault();
    var src = window.highlights[dragging.hl], dst = window.highlights[t.id], tagId = dragging.tag, move = e.altKey;
    dragging = null;
    if(!src || !dst) { return; }
    var name = window.tags['' + tagId] ? window.tags['' + tagId].path : tagId;
    var chain = Promise.resolve();
    if((dst.tags || []).indexOf(tagId) === -1) { chain = postTags(dst, (dst.tags || []).concat([tagId])); }
    else if(!move) { JQ.toast(L('Ese incidente ya tiene el código «' + name + '».', 'That incident already has the code “' + name + '”.')); return; }
    if(move) {
      var rest = (src.tags || []).filter(function(i) { return i !== tagId; });
      chain = chain.then(function() { return rest.length ? postTags(src, rest) : window.deleteURL(updateUrl(src)); });
    }
    chain.then(function() {
      if(window.jqSaved) { window.jqSaved((move ? L('Código movido: ', 'Code moved: ') : L('Código copiado: ', 'Code copied: ')) + name); }
    }, JQ.err(L('No se pudo recodificar', 'Could not recode')));
  });

  var barBuilt = false;
  function buildBar() {
    var bar = JQ.$id('jq-doctools');
    if(!bar || barBuilt) { return !!bar; }
    barBuilt = true;
    function seg(which, icon, es, en) {
      return h('button', {type: 'button', class: 'jq-mg-seg', id: 'jq-mg-' + which, 'data-side': which, 'aria-pressed': 'false',
        title: es, 'aria-label': es, onclick: function() { setSide(which); }}, h('i', {class: 'fas ' + icon, 'aria-hidden': 'true'}));
    }
    var box = h('div', {class: 'jq-mg-switch', role: 'group', 'aria-label': L('Posición de los códigos', 'Codes position'), id: 'jq-mg-switch'}, [
      h('span', {class: 'jq-mg-switch-label', text: L('Códigos', 'Codes')}),
      seg('left', 'fa-align-left', 'Códigos a la izquierda del texto', 'Codes on the left of the text'),
      seg('right', 'fa-align-right', 'Códigos a la derecha del texto', 'Codes on the right of the text')
    ]);
    box.querySelector('#jq-mg-left').title = L('Códigos a la izquierda del texto', 'Codes on the left of the text');
    box.querySelector('#jq-mg-right').title = L('Códigos a la derecha del texto', 'Codes on the right of the text');
    var filt = h('span', {class: 'jq-mg-filter', id: 'jq-mg-filter', hidden: true});
    bar.appendChild(filt);
    bar.appendChild(box);
    return true;
  }
  function setSide(s) {
    side = s; JQ.store(sideKey, JSON.stringify(side));
    row.setAttribute('data-side', side);
    syncBar(); schedule();
  }
  function syncBar() {
    if(!buildBar()) { return; }
    ['left', 'right'].forEach(function(s) {
      var b = JQ.$id('jq-mg-' + s);
      if(b) { b.setAttribute('aria-pressed', side === s ? 'true' : 'false'); b.classList.toggle('is-on', side === s); }
    });
    var f = JQ.$id('jq-mg-filter');
    if(f) {
      f.hidden = filterTag === null; f.innerHTML = '';
      if(filterTag !== null && window.tags['' + filterTag]) {
        var t = window.tags['' + filterTag];
        f.style.setProperty('--hl', tagColor(t));
        f.appendChild(h('span', {text: L('Solo: ', 'Only: ') + t.path}));
        f.appendChild(h('button', {type: 'button', 'aria-label': L('Quitar filtro', 'Clear filter'), onclick: function() { setFilter(filterTag); }}, '×'));
      } else if(filterTag !== null) { filterTag = null; }
    }
  }

  ['setHighlight', 'removeHighlight', 'updateTagsList', 'loadMemos', 'renderMemosList', 'loadDocument'].forEach(function(name) {
    var orig = window[name];
    if(typeof orig !== 'function') { return; }
    window[name] = function() {
      var r = orig.apply(this, arguments);
      if(name === 'loadDocument') { focusHl = focusTag = null; }
      if(r && typeof r.then === 'function') { r.then(schedule, schedule); }
      schedule();
      return r;
    };
  });
  if(window.ResizeObserver) {
    var ro = new ResizeObserver(function(entries) {
      scroll.classList.toggle('jq-mg-compact', scroll.clientWidth < 720);
      schedule();
    });
    ro.observe(view); ro.observe(scroll);
  }
  window.addEventListener('resize', schedule);
  document.addEventListener('jq:doczoom', function() { schedule(); window.setTimeout(schedule, 120); });   /* el texto se reajusta al cambiar la letra */
  new MutationObserver(schedule).observe(JQ.$id('document-contents'), {childList: true});
  if(X && X.onChange) { X.onChange(schedule); }
  var tries = 0, t = window.setInterval(function() { if(buildBar() || ++tries > 50) { window.clearInterval(t); syncBar(); } }, 200);
  row.setAttribute('data-side', side);
  schedule();
})();
