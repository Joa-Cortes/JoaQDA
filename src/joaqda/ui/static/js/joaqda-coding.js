(function() {
  'use strict';
  var JQ = window.JQ, L = JQ.L, h = JQ.h, X = JQ.X, U = window.jq_urls || {};

  function tagList() { return Object.keys(tags).map(function(k) { return tags[k]; }).sort(function(a, b) { return a.path < b.path ? -1 : a.path > b.path ? 1 : 0; }); }
  function byPath(path) { return tagList().filter(function(t) { return t.path === path; })[0] || null; }
  function leaf(path) { return path.substr(path.lastIndexOf('.') + 1); }
  function children(tag) { return tagList().filter(function(t) { return t.path.indexOf(tag.path + '.') === 0; }); }
  function hasSubcodes() { return tagList().some(function(t) { return t.path.indexOf('.') > 0; }); }
  function needDoc() {
    if(window.current_document === null || window.current_document === undefined) {
      JQ.toast(L('Abre un documento de texto para codificar.', 'Open a text document to code.')); return false;
    }
    return true;
  }
  function selection() {
    var s = window.describeSelection();
    return s || window.current_selection || null;
  }

  function createTag(path, description) {
    return window.postJSON('/api/project/' + window.project_id + '/tag/new', {path: path, description: description || ''});
  }

  function ensureTag(path, color) {
    var existing = byPath(path);
    var p = existing ? Promise.resolve(existing.id) : createTag(path).then(function(r) { return r.id; });
    return p.then(function(id) {
      if(color && window.jqColorOverrides && !window.jqColorOverrides[id]) {
        window.jqColorOverrides[id] = color;
        JQ.store(window.jqColorKey, JSON.stringify(window.jqColorOverrides));
        window.setTimeout(function() { window.updateTagsList(); }, 400);
      }
      return id;
    });
  }

  var lastCode = JQ.loadJSON('jq-lastcode-' + window.project_id, null);
  function codeSelection(tagIds, sel, label) {
    if(!needDoc()) { return Promise.resolve(); }
    sel = sel || selection();
    if(!sel) { JQ.toast(L('Selecciona primero un pasaje del texto.', 'Select a passage of text first.')); return Promise.resolve(); }
    return window.postJSON('/api/project/' + window.project_id + '/document/' + window.current_document + '/highlight/new',
      {start_offset: sel[0], end_offset: sel[1], tags: tagIds}).then(function() {
      lastCode = tagIds; JQ.store('jq-lastcode-' + window.project_id, JSON.stringify(lastCode));
      window.getSelection().removeAllRanges();
      if(window.jqSaved) { window.jqSaved(L('Codificado: ', 'Coded: ') + (label || tagIds.map(function(i) { return tags[i] ? tags[i].path : i; }).join(', '))); }
    }).catch(JQ.err(L('No se pudo codificar', 'Could not code')));
  }
  JQ.codeSelection = codeSelection;
  JQ.setLastCode = function(ids) { lastCode = ids.slice(); JQ.store('jq-lastcode-' + window.project_id, JSON.stringify(lastCode)); };
  JQ.getLastCode = function() { return (lastCode || []).slice(); };

  function blockOf(node) {
    var el = node && node.nodeType === 3 ? node.parentNode : node;
    return el && el.closest ? el.closest('p, li, h1, h2, h3, h4, h5, blockquote, pre, td, th') : null;
  }
  function blockOffsets(el) {
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    var first = null, last = null, n;
    while((n = w.nextNode())) { if(n.textContent.trim()) { if(!first) { first = n; } last = n; } }
    if(!first) { return null; }
    var s = window.describePos(first, first.textContent.search(/\S/));
    var e = window.describePos(last, last.textContent.replace(/\s+$/, '').length);
    return (s === null || e === null || e <= s) ? null : [s, e];
  }

  function inVivo() {
    if(!needDoc()) { return; }
    var sel = selection();
    var text = window.getSelection().toString().replace(/\s+/g, ' ').trim();
    if(!sel || !text) { JQ.toast(L('Selecciona las palabras que darán nombre al código (código in vivo).', 'Select the words that will name the code (in-vivo code).')); return; }
    var name = text.replace(/[.]/g, '').slice(0, 60);
    ensureTag(name).then(function(id) { return codeSelection([id], sel, name); }).catch(JQ.err(L('No se pudo crear el código', 'Could not create the code')));
  }
  function withActive() {
    var ids = JQ.activeTagIds();
    if(!ids.length) { JQ.toast(L('Activa uno o más códigos con las casillas de la lista de códigos.', 'Activate one or more codes with the checkboxes in the code list.')); return; }
    codeSelection(ids);
  }
  function favoritesMenu(anchor) {
    var favs = JQ.favoriteTags();
    var items = favs.map(function(t) { return {label: t.path, icon: 'fa-star', action: function() { if(selection() && window.current_document) { codeSelection([t.id]); } else { window.loadTag(t.path); } }}; });
    if(!items.length) { items = [{label: L('Aún no hay categorías centrales (usa la ★ de la lista de códigos)', 'No core categories yet (use the ★ in the code list)'), disabled: true}]; }
    JQ.menu(anchor, items);
  }
  function selectParagraph() {
    var sel = window.getSelection();
    var el = blockOf(sel.anchorNode);
    if(!el || !window.document_contents.contains(el)) { JQ.toast(L('Haz clic dentro del párrafo que quieres seleccionar.', 'Click inside the paragraph you want to select.')); return; }
    var r = document.createRange(); r.selectNodeContents(el);
    sel.removeAllRanges(); sel.addRange(r);
    window.current_selection = window.describeSelection();
  }
  var PENS = [['#FACC15', 'Amarillo', 'Yellow'], ['#22C55E', 'Verde', 'Green'], ['#3B82F6', 'Azul', 'Blue'], ['#EC4899', 'Rosa', 'Pink'], ['#FB923C', 'Naranja', 'Orange']];
  function pen(p) {
    if(!needDoc()) { return; }
    var sel = selection();
    if(!sel) { JQ.toast(L('Selecciona primero un pasaje del texto.', 'Select a passage of text first.')); return; }
    var path = L('Colores', 'Colours') + '.' + L(p[1], p[2]);
    ensureTag(path, p[0]).then(function(id) { return codeSelection([id], sel, path); }).catch(JQ.err(L('No se pudo codificar', 'Could not code')));
  }
  var EMOS = [['😊', 'Positivo', 'Positive'], ['😐', 'Neutro', 'Neutral'], ['🙁', 'Negativo', 'Negative'], ['💡', 'Idea', 'Idea'], ['⭐', 'Importante', 'Important']];
  function emoMenu(anchor) {
    JQ.menu(anchor, EMOS.map(function(e) {
      return {label: e[0] + '  ' + L(e[1], e[2]), action: function() {
        if(!needDoc()) { return; }
        var sel = selection();
        if(!sel) { JQ.toast(L('Selecciona primero un pasaje del texto.', 'Select a passage of text first.')); return; }
        var path = L('Emoticódigos', 'Emoticodes') + '.' + e[0] + ' ' + L(e[1], e[2]);
        ensureTag(path).then(function(id) { return codeSelection([id], sel, path); }).catch(JQ.err(L('No se pudo codificar', 'Could not code')));
      }};
    }));
  }
  function repeatLast() {
    var ids = (lastCode || []).filter(function(i) { return tags[i]; });
    if(!ids.length) { JQ.toast(L('Todavía no has aplicado ningún código.', 'You have not applied any code yet.')); return; }
    codeSelection(ids);
  }
  function removeCodes() {
    if(!needDoc()) { return; }
    var sel = selection();
    if(!sel) { JQ.toast(L('Selecciona primero el pasaje del que quitar codificaciones.', 'Select the passage to remove codings from.')); return; }
    var hits = Object.keys(window.highlights).filter(function(id) {
      var hl = window.highlights[id]; return hl.start_offset < sel[1] && hl.end_offset > sel[0];
    });
    if(!hits.length) { JQ.toast(L('No hay codificaciones en la selección.', 'No codings in the selection.')); return; }
    JQ.confirm(L('Quitar codificaciones', 'Remove codings'), L('Se eliminarán ', 'This will delete ') + hits.length + L(' incidente(s) codificado(s) que tocan la selección.', ' coded incident(s) touching the selection.'),
      L('Quitar', 'Remove'), function() {
        return Promise.all(hits.map(function(id) {
          return window.deleteURL('/api/project/' + window.project_id + '/document/' + window.current_document + '/highlight/' + id);
        })).then(function() { return true; }, JQ.err(L('No se pudo quitar', 'Could not remove')));
      }, true);
  }

  var TOOLBAR = [
    ['jq-t-vivo', 'fa-quote-right', 'Codificar con código nuevo (in vivo)', 'Code with a new code (in vivo)', inVivo],
    ['jq-t-active', 'fa-check-double', 'Codificar con los códigos activados', 'Code with the activated codes', withActive],
    ['jq-t-fav', 'fa-star', 'Codificar con categorías centrales', 'Code with core categories', favoritesMenu],
    ['jq-t-para', 'fa-paragraph', 'Seleccionar el párrafo', 'Select the paragraph', selectParagraph]
  ];

  function buildToolbar() {
    var reader = document.querySelector('.jq-reader');
    var scroll = JQ.$id('jq-reader-scroll');
    if(!reader || !scroll || JQ.$id('jq-doctools')) { return; }
    var bar = h('div', {id: 'jq-doctools', class: 'jq-doctools', role: 'toolbar', 'aria-label': L('Herramientas de codificación', 'Coding tools')});
    function btn(id, icon, es, en, fn, extra) {
      var b = h('button', {type: 'button', id: id, class: 'jq-tb', title: L(es, en), 'aria-label': L(es, en), 'data-jq-menu': extra ? '1' : null,
        onmousedown: function(e) { e.preventDefault(); },
        onclick: function(e) { fn(e.currentTarget); }}, h('i', {class: 'fas ' + icon, 'aria-hidden': 'true'}));
      bar.appendChild(b); return b;
    }
    TOOLBAR.forEach(function(t) { btn(t[0], t[1], t[2], t[3], t[4], t[0] === 'jq-t-fav'); });
    bar.appendChild(h('span', {class: 'jq-tb-sep', role: 'separator'}));
    PENS.forEach(function(p) {
      var b = btn('jq-pen-' + p[1], 'fa-highlighter', L('Resaltar en ', 'Highlight in ') + L(p[1], p[2]).toLowerCase(), 'Highlight in ' + p[2].toLowerCase(), function() { pen(p); });
      b.style.setProperty('--pen', p[0]); b.classList.add('jq-pen');
    });
    bar.appendChild(h('span', {class: 'jq-tb-sep', role: 'separator'}));
    btn('jq-t-emo', 'fa-smile', 'Emoticódigos', 'Emoticodes', emoMenu, true);
    btn('jq-t-smart', 'fa-lightbulb', 'Herramienta de codificación abierta', 'Open coding tool', function() { JQ.smartCoding(); });
    btn('jq-t-repeat', 'fa-redo', 'Repetir el último código aplicado', 'Repeat the last applied code', repeatLast);
    btn('jq-t-remove', 'fa-eraser', 'Quitar las codificaciones de la selección', 'Remove codings from the selection', removeCodes);
    btn('jq-t-memo', 'fa-sticky-note', 'Memo en el documento (sobre la selección)', 'In-document memo (on the selection)', function() { JQ.newInDocumentMemo(); });
    reader.insertBefore(bar, scroll);
  }

  var smart = null;
  JQ.smartCoding = function() {
    if(smart) { smart.close(); return; }
    if(!needDoc()) { return; }
    var blocks = [].slice.call(window.document_contents.querySelectorAll('p, li, h1, h2, h3, h4, h5, blockquote, td'))
      .filter(function(e) { return e.textContent.trim().length > 1 && !e.querySelector('p, li, blockquote'); });
    if(!blocks.length) { JQ.toast(L('Este documento no tiene texto para codificar.', 'This document has no text to code.')); return; }
    var pos = 0;
    var panel = h('div', {id: 'jq-smart', class: 'jq-smart', role: 'dialog', 'aria-label': L('Herramienta de codificación abierta', 'Open coding tool')});
    var head = h('div', {class: 'jq-smart-head'}, [h('strong', {text: L('Codificación abierta', 'Open coding')}),
      h('button', {type: 'button', class: 'jq-x', 'aria-label': L('Cerrar', 'Close'), onclick: function() { smart.close(); }}, '×')]);
    var progress = h('div', {class: 'jq-smart-progress'});
    var quote = h('blockquote', {class: 'jq-smart-quote'});
    var codes = h('div', {class: 'jq-smart-codes'});
    var search = JQ.input('text', '', {placeholder: L('Otro código: escribe y Enter (crea si no existe)', 'Another code: type and Enter (created if new)'), 'aria-label': L('Otro código', 'Another code')});
    var nav = h('div', {class: 'jq-smart-nav'}, [
      h('button', {type: 'button', class: 'btn btn-sm btn-outline-secondary', text: L('← Anterior', '← Previous'), onclick: function() { go(pos - 1); }}),
      h('button', {type: 'button', class: 'btn btn-sm btn-outline-secondary', text: L('Omitir →', 'Skip →'), onclick: function() { go(pos + 1); }})
    ]);
    panel.appendChild(head); panel.appendChild(progress); panel.appendChild(quote); panel.appendChild(codes); panel.appendChild(search); panel.appendChild(nav);
    document.body.appendChild(panel);

    function candidates() {
      var recent = JQ.loadJSON('jq-recent-' + window.project_id, []);
      var seen = {}, out = [];
      JQ.favoriteTags().map(function(t) { return t.id; }).concat(JQ.activeTagIds(), recent).forEach(function(i) {
        if(tags[i] && !seen[i]) { seen[i] = 1; out.push(tags[i]); }
      });
      return out.slice(0, 9);
    }
    function covered(off) {
      return Object.keys(window.highlights).some(function(id) { var hl = window.highlights[id]; return hl.start_offset <= off[0] && hl.end_offset >= off[1]; });
    }
    function go(i) {
      if(i < 0) { i = 0; }
      if(i >= blocks.length) { JQ.toast(L('Llegaste al final del documento.', 'You reached the end of the document.')); smart.close(); return; }
      pos = i;
      blocks.forEach(function(b) { b.classList.remove('jq-smart-current'); });
      var el = blocks[pos]; el.classList.add('jq-smart-current');
      el.scrollIntoView({block: 'center', behavior: 'smooth'});
      var off = blockOffsets(el);
      progress.textContent = L('Párrafo ', 'Paragraph ') + (pos + 1) + L(' de ', ' of ') + blocks.length + (off && covered(off) ? L(' · ya codificado', ' · already coded') : '');
      quote.textContent = el.textContent.trim().slice(0, 240);
      codes.innerHTML = '';
      var cands = candidates();
      if(!cands.length) { codes.appendChild(h('p', {class: 'text-muted', text: L('Marca categorías centrales (★) o activa códigos para verlos aquí con las teclas 1–9.', 'Mark core categories (★) or activate codes to see them here with keys 1–9.')})); }
      cands.forEach(function(t, k) {
        codes.appendChild(h('button', {type: 'button', class: 'jq-smart-code', style: '--hl:' + window.jqTagColor(t), onclick: function() { apply(t.id); }},
          [h('kbd', {text: String(k + 1)}), ' ' + t.path]));
      });
    }
    function apply(id) {
      var off = blockOffsets(blocks[pos]);
      if(!off) { go(pos + 1); return; }
      codeSelection([id], off, tags[id] && tags[id].path).then(function() { go(pos + 1); });
    }
    search.addEventListener('keydown', function(e) {
      e.stopPropagation();
      if(e.key === 'Enter' && search.value.trim()) {
        e.preventDefault();
        var v = search.value.trim(); search.value = '';
        ensureTag(v).then(apply, JQ.err(L('No se pudo crear el código', 'Could not create the code')));
      }
    });
    function onKey(e) {
      if(/INPUT|TEXTAREA|SELECT/.test((e.target.tagName || ''))) { return; }
      if(e.key >= '1' && e.key <= '9') { var c = candidates()[+e.key - 1]; if(c) { e.preventDefault(); apply(c.id); } }
      else if(e.key === 'ArrowRight') { e.preventDefault(); go(pos + 1); }
      else if(e.key === 'ArrowLeft') { e.preventDefault(); go(pos - 1); }
      else if(e.key === 'Escape') { smart.close(); }
    }
    document.addEventListener('keydown', onKey);
    smart = {close: function() {
      document.removeEventListener('keydown', onKey);
      blocks.forEach(function(b) { b.classList.remove('jq-smart-current'); });
      panel.remove(); smart = null;
    }};

    var first = 0;
    for(var i = 0; i < blocks.length; i++) { var o = blockOffsets(blocks[i]); if(o && !covered(o)) { first = i; break; } }
    go(first);
  };

  function moveTag(src, dest) {
    if(dest && (dest.id === src.id || dest.path.indexOf(src.path + '.') === 0)) { return Promise.reject(new Error(L('No se puede mover un código dentro de sí mismo.', 'A code cannot be moved into itself.'))); }
    var base = dest ? dest.path + '.' + leaf(src.path) : leaf(src.path);
    var subtree = [src].concat(children(src));
    var plan = subtree.map(function(t) { return {tag: t, path: base + t.path.substr(src.path.length)}; });
    var clash = plan.filter(function(p) { var e = byPath(p.path); return e && e.id !== p.tag.id; })[0];
    if(clash) { return Promise.reject(new Error(L('Ya existe un código con la ruta «', 'A code already exists with path “') + clash.path + '».')); }
    var done = [];
    var chain = Promise.resolve();
    plan.forEach(function(p) {
      if(p.tag.path === p.path) { return; }
      chain = chain.then(function() {
        return window.postJSON('/api/project/' + window.project_id + '/tag/' + p.tag.id, {path: p.path}).then(function() { done.push(p); });
      });
    });
    var run = function() { return chain; };
    var work = (JQ.undo && JQ.undo.group) ? JQ.undo.group(L('Código movido', 'Code moved'), run) : run();
    return work.then(function() {
      plan.forEach(function(p) { if(window.tags[p.tag.id]) { window.tags[p.tag.id].path = p.path; } });
      window.updateTagsList();
    }, function(err) {
      /* en la versión web otro usuario puede haber cambiado algo a mitad: se devuelve todo a su sitio */
      var back = Promise.resolve();
      done.slice().reverse().forEach(function(p) {
        back = back.then(function() { return window.postJSON('/api/project/' + window.project_id + '/tag/' + p.tag.id, {path: p.tag.path}); }).catch(function() {});
      });
      return back.then(function() { window.updateTagsList(); throw err; });
    });
  }

  JQ.moveTag = moveTag;

  function creativeCoding() {
    var board = h('div', {class: 'jq-board'});
    var rootZone = h('div', {class: 'jq-dropzone', text: L('Suelta aquí para dejarlo como código principal', 'Drop here to make it a top-level code')});
    var newName = JQ.input('text', '', {placeholder: L('Nuevo código (Enter)', 'New code (Enter)'), 'aria-label': L('Nuevo código', 'New code')});
    var dragId = null;
    var modal;
    function draw() {
      board.innerHTML = '';
      var list = tagList();
      if(!list.length) { board.appendChild(h('p', {class: 'text-muted', text: L('Crea tu primer código arriba.', 'Create your first code above.')})); }
      list.forEach(function(t) {
        var depth = t.path.split('.').length - 1;
        var card = h('div', {class: 'jq-card', draggable: 'true', style: '--hl:' + window.jqTagColor(t) + ';--depth:' + depth, tabindex: '0',
          title: t.description || t.path,
          ondragstart: function(e) { dragId = t.id; e.dataTransfer.setData('text/plain', String(t.id)); e.dataTransfer.effectAllowed = 'move'; card.classList.add('is-drag'); },
          ondragend: function() { dragId = null; card.classList.remove('is-drag'); },
          ondragover: function(e) { if(dragId !== null && dragId !== t.id) { e.preventDefault(); card.classList.add('is-over'); } },
          ondragleave: function() { card.classList.remove('is-over'); },
          ondrop: function(e) {
            e.preventDefault(); card.classList.remove('is-over');
            var src = tags[dragId]; if(!src) { return; }
            if(e.altKey) {
              JQ.confirm(L('Fusionar códigos', 'Merge codes'), L('Los incidentes de «', 'Incidents of “') + src.path + L('» pasarán a «', '” will move to “') + t.path + L('» y el primero se eliminará.', '” and the first one will be deleted.'), L('Fusionar', 'Merge'), function() {
                return window.postJSON('/api/project/' + window.project_id + '/tag/merge', {src: src.id, dest: t.id}).then(function() { return true; }, JQ.err(L('No se pudo fusionar', 'Could not merge')));
              });
            } else { moveTag(src, t).catch(JQ.err(L('No se pudo mover', 'Could not move'))); }
          }
        }, [h('span', {class: 'jq-card-name', text: leaf(t.path)}), h('small', {text: t.path.indexOf('.') > 0 ? t.path.substr(0, t.path.lastIndexOf('.')) : ''}), h('span', {class: 'badge badge-secondary badge-pill', text: t.count})]);
        board.appendChild(card);
      });
    }
    rootZone.addEventListener('dragover', function(e) { if(dragId !== null) { e.preventDefault(); rootZone.classList.add('is-over'); } });
    rootZone.addEventListener('dragleave', function() { rootZone.classList.remove('is-over'); });
    rootZone.addEventListener('drop', function(e) {
      e.preventDefault(); rootZone.classList.remove('is-over');
      var src = tags[dragId]; if(src) { moveTag(src, null).catch(JQ.err(L('No se pudo mover', 'Could not move'))); }
    });
    newName.addEventListener('keydown', function(e) {
      if(e.key === 'Enter' && newName.value.trim()) { e.preventDefault(); var v = newName.value.trim(); newName.value = ''; createTag(v).catch(JQ.err(L('No se pudo crear el código', 'Could not create the code'))); }
    });
    modal = JQ.modal({title: L('Codificación axial (organizar categorías)', 'Axial coding (organise categories)'), size: 'xl',
      body: [h('p', {class: 'text-muted', text: L('Arrastra un código sobre otro para convertirlo en subcódigo (se mueven también sus subcódigos); Alt + soltar fusiona. Los cambios se guardan al instante.',
                                                  'Drag a code onto another to make it a sub-code (its sub-codes move too); Alt + drop merges. Changes are saved instantly.')}),
             JQ.field(L('Nuevo código', 'New code'), newName), rootZone, board],
      onClose: function() { JQ.boardRefresh = null; }});
    JQ.boardRefresh = function() { window.setTimeout(draw, 150); };
    draw();
  }

  function subcodeStats() {
    var parents = tagList().filter(function(t) { return children(t).length; });
    var roots = {}; tagList().forEach(function(t) { if(t.path.indexOf('.') > 0) { roots[t.path.split('.')[0]] = 1; } });
    var sel = JQ.select([['', L('Todos los códigos principales', 'All top-level codes')]].concat(parents.map(function(p) { return [p.path, p.path]; })), '');
    var out = h('div');
    function draw() {
      out.innerHTML = '';
      var rows;
      if(sel.value) {
        var p = byPath(sel.value);
        rows = tagList().filter(function(t) { return t.path.indexOf(p.path + '.') === 0 && t.path.split('.').length === p.path.split('.').length + 1; });
      } else {
        rows = tagList().filter(function(t) { return roots[t.path] && t.path.indexOf('.') === -1; });
      }
      var data = rows.map(function(t) {
        var own = t.count, total = own + children(t).reduce(function(s, c) { return s + c.count; }, 0);
        return {path: t.path, own: own, total: total, subs: children(t).length};
      });
      var max = data.reduce(function(m, r) { return Math.max(m, r.total); }, 0) || 1;
      var tb = h('tbody');
      data.forEach(function(r) {
        tb.appendChild(h('tr', {}, [h('td', {text: r.path}), h('td', {class: 'text-right', text: r.own}), h('td', {class: 'text-right', text: r.total}), h('td', {class: 'text-right', text: r.subs}),
          h('td', {style: 'width:30%'}, h('div', {class: 'jq-bar'}, h('span', {style: 'width:' + Math.round(r.total / max * 100) + '%'})))]));
      });
      out.appendChild(h('table', {class: 'table table-sm'}, [h('thead', {}, h('tr', {}, [L('Código', 'Code'), L('Incidentes propios', 'Own incidents'), L('Con subcódigos', 'With sub-codes'), L('Subcódigos', 'Sub-codes'), ''].map(function(t) { return h('th', {text: t}); }))), tb]));
      out._data = data;
    }
    sel.addEventListener('change', draw);
    JQ.modal({title: L('Estadística de subcategorías', 'Sub-code statistics'), size: 'lg', body: [JQ.field(L('Código principal', 'Parent code'), sel), out],
      buttons: [{label: L('Descargar CSV', 'Download CSV'), onClick: function() {
        var lines = [['codigo', 'segmentos_propios', 'segmentos_con_subcodigos', 'subcodigos']].concat(out._data.map(function(r) { return [r.path, r.own, r.total, r.subs]; }))
          .map(function(r) { return r.map(function(c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
        var a = h('a', {href: URL.createObjectURL(new Blob(['\uFEFF' + lines], {type: 'text/csv'})), download: 'estadistica-subcodigos.csv'});
        document.body.appendChild(a); a.click(); a.remove(); return false;
      }}, {label: L('Cerrar', 'Close'), primary: true}]});
    draw();
  }

  function manageFavorites() {
    var list = h('div', {class: 'jq-checks'});
    tagList().forEach(function(t) {
      var on = X.data && X.data.favorites.indexOf(t.id) !== -1;
      list.appendChild(h('label', {class: 'jq-check-row'}, [h('input', {type: 'checkbox', checked: on ? true : null, onchange: function(e) {
        X.update(function(d) { var i = d.favorites.indexOf(t.id); if(e.target.checked && i === -1) { d.favorites.push(t.id); } if(!e.target.checked && i !== -1) { d.favorites.splice(i, 1); } }).catch(JQ.err(L('No se pudo guardar', 'Could not save')));
      }}), ' ' + t.path]));
    });
    JQ.modal({title: L('Categorías centrales', 'Core categories'), body: [h('p', {class: 'text-muted', text: L('Las categorías centrales aparecen en el botón ★ del visor y en la herramienta de codificación inteligente.', 'Core categories appear in the viewer’s ★ button and in the smart coding tool.')}), list]});
  }

  function shortcuts() {
    var keys = '123456789abcdefghijklmnopqrstuvwxyz'.split('');
    var rows = h('tbody');
    var map = Object.assign({}, X.data ? X.data.shortcuts : {});
    function draw() {
      rows.innerHTML = '';
      Object.keys(map).sort().forEach(function(k) {
        rows.appendChild(h('tr', {}, [h('td', {}, h('kbd', {text: 'Alt + ' + k.toUpperCase()})), h('td', {text: tags[map[k]] ? tags[map[k]].path : L('(código eliminado)', '(deleted code)')}),
          h('td', {}, h('button', {type: 'button', class: 'btn btn-sm btn-outline-danger', text: L('Quitar', 'Remove'), onclick: function() { delete map[k]; draw(); }}))]));
      });
      if(!Object.keys(map).length) { rows.appendChild(h('tr', {}, h('td', {colspan: '3', class: 'text-muted', text: L('Sin accesos directos todavía.', 'No shortcuts yet.')}))); }
    }
    var keySel = JQ.select(keys.map(function(k) { return [k, k.toUpperCase()]; }), '1');
    var codeSel = JQ.select(tagList().map(function(t) { return [t.id, t.path]; }), '');
    var add = h('button', {type: 'button', class: 'btn btn-outline-primary', text: L('Asignar', 'Assign'), onclick: function() { if(codeSel.value) { map[keySel.value] = +codeSel.value; draw(); } }});
    JQ.modal({title: L('Accesos directos para códigos', 'Code shortcuts'), size: 'lg',
      body: [h('p', {class: 'text-muted', text: L('Con un pasaje seleccionado, pulsa Alt + la tecla para aplicar el código.', 'With a passage selected, press Alt + the key to apply the code.')}),
             h('div', {class: 'form-inline mb-3'}, [h('span', {text: 'Alt + '}), keySel, h('span', {text: ' → '}), codeSel, add]),
             h('table', {class: 'table table-sm'}, [h('thead', {}, h('tr', {}, [L('Tecla', 'Key'), L('Código', 'Code'), ''].map(function(t) { return h('th', {text: t}); }))), rows])],
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Guardar', 'Save'), primary: true, onClick: function() {
        return X.update(function(d) { d.shortcuts = map; }).then(function() { return true; }, JQ.err(L('No se pudo guardar', 'Could not save')));
      }}]});
    draw();
  }
  document.addEventListener('keydown', function(e) {
    if(!e.altKey || e.ctrlKey || e.metaKey || !X.data || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName || '')) { return; }
    var id = X.data.shortcuts[(e.key || '').toLowerCase()];
    if(id && tags[id]) { e.preventDefault(); codeSelection([id]); }
  });

  function aliasTable() {
    var inputs = {};
    var tb = h('tbody');
    tagList().forEach(function(t) {
      var inp = JQ.input('text', (X.data && X.data.aliases[t.id]) || '', {maxlength: 100, class: 'form-control form-control-sm', 'aria-label': L('Alias de ', 'Alias of ') + t.path});
      inputs[t.id] = inp;
      tb.appendChild(h('tr', {}, [h('td', {text: t.path}), h('td', {}, inp), h('td', {class: 'text-right', text: t.count})]));
    });
    JQ.modal({title: L('Alias de códigos', 'Code aliases'), size: 'lg',
      body: [h('p', {class: 'text-muted', text: L('Un alias es un nombre corto o alternativo que se muestra junto al código en la lista (por ejemplo, la sigla usada en tu libro de códigos).', 'An alias is a short or alternative name shown next to the code in the list (for example the abbreviation used in your codebook).')}),
             h('table', {class: 'table table-sm'}, [h('thead', {}, h('tr', {}, [L('Código', 'Code'), 'Alias', L('Incidentes', 'Incidents')].map(function(t) { return h('th', {text: t}); }))), tb])],
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Guardar', 'Save'), primary: true, onClick: function() {
        return X.update(function(d) {
          d.aliases = {};
          Object.keys(inputs).forEach(function(id) { var v = inputs[id].value.trim(); if(v) { d.aliases[id] = v; } });
        }).then(function() { return true; }, JQ.err(L('No se pudo guardar', 'Could not save')));
      }}]});
  }

  function codeCloud() {
    var metric = JQ.select([['count', L('Tamaño según incidentes', 'Size by incidents')], ['docs', L('Tamaño según documentos', 'Size by documents')]], 'count');
    var cloud = h('div', {class: 'jq-cloud', role: 'list'});
    var modal;
    function draw() {
      cloud.innerHTML = '';
      var list = tagList();
      var val = function(t) { return metric.value === 'count' ? t.count : (t.documents_count !== undefined ? t.documents_count : t.count); };
      var max = list.reduce(function(m, t) { return Math.max(m, val(t)); }, 0) || 1;
      if(!list.length) { cloud.appendChild(h('p', {class: 'text-muted', text: L('Aún no hay códigos.', 'No codes yet.')})); }

      list.slice().sort(function(a, b) { return ((a.id * 7919) % 101) - ((b.id * 7919) % 101); }).forEach(function(t) {
        var size = 0.85 + 2.6 * (Math.log(1 + val(t)) / Math.log(1 + max));
        cloud.appendChild(h('a', {href: '#', role: 'listitem', class: 'jq-cloud-word' + (t.count ? '' : ' is-empty'), style: 'font-size:' + size.toFixed(2) + 'rem;color:' + window.jqTagColor(t),
          title: t.path + ' · ' + t.count + L(' incidentes', ' incidents'), text: leaf(t.path), onclick: function(e) { e.preventDefault(); modal.close(); window.loadTag(t.path); }}));
      });
    }
    metric.addEventListener('change', draw);
    modal = JQ.modal({title: L('Nube de categorías', 'Category cloud'), size: 'xl', body: [JQ.field(L('Tamaño', 'Size'), metric), cloud]});
    draw();
  }

  function importExcel() {
    var file = h('input', {type: 'file', class: 'form-control-file', accept: '.xlsx,.xlsm,.csv,.tsv'});
    var area = h('div');
    var rows = null, sels = {};
    function pickCol(head, names) {
      for(var i = 0; i < head.length; i++) { if(names.indexOf(String(head[i]).trim().toLowerCase()) !== -1) { return i; } }
      return -1;
    }
    file.addEventListener('change', function() {
      if(!file.files[0]) { return; }
      var f = new FormData(); f.append('file', file.files[0]);
      area.textContent = L('Leyendo…', 'Reading…');
      JQ.postForm(JQ.api('/table_preview'), f).then(function(r) {
        rows = r.sheets[0].rows; area.innerHTML = '';
        var head = rows[0] || [];
        var opts = head.map(function(c, i) { return [i, window.JQParsers.columnLetter(i) + ' · ' + (String(c) || '…')]; });
        sels.path = JQ.select(opts, Math.max(0, pickCol(head, ['código', 'codigo', 'code', 'path', 'tag', 'name', 'nombre'])));
        sels.desc = JQ.select([[-1, L('(sin descripción)', '(no description)')]].concat(opts), pickCol(head, ['descripción', 'descripcion', 'description']));
        sels.memo = JQ.select([[-1, L('(sin memo)', '(no memo)')]].concat(opts), pickCol(head, ['memo', 'nota', 'notas', 'note', 'notes']));
        area.appendChild(JQ.field(L('Columna del código (ruta con puntos para subcódigos)', 'Code column (dotted path for sub-codes)'), sels.path));
        area.appendChild(JQ.field(L('Columna de la descripción', 'Description column'), sels.desc));
        area.appendChild(JQ.field(L('Columna del memo', 'Memo column'), sels.memo));
        area.appendChild(h('p', {class: 'text-muted', text: (rows.length - 1) + L(' filas', ' rows')}));
      }, function(e) { area.textContent = ''; JQ.toast(L('No se pudo leer la tabla', 'Could not read the table'), String(e.message || e), true); });
    });
    JQ.modal({title: L('Importar códigos y memos desde tabla Excel', 'Import codes and memos from an Excel table'), size: 'lg',
      body: [h('p', {class: 'text-muted', text: L('Los códigos que ya existen se conservan; si hay memo, se crea un memo vinculado al código.', 'Codes that already exist are kept; if there is a memo, a memo linked to the code is created.')}),
             JQ.field(L('Archivo (.xlsx, .csv)', 'File (.xlsx, .csv)'), file), area],
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Importar', 'Import'), primary: true, onClick: function() {
        if(!rows) { file.focus(); return false; }
        var p = +sels.path.value, d = +sels.desc.value, m = +sels.memo.value;
        var jobs = rows.slice(1).map(function(r) { return {path: String(r[p] || '').trim(), desc: d >= 0 ? String(r[d] || '').trim() : '', memo: m >= 0 ? String(r[m] || '').trim() : ''}; })
          .filter(function(j) { return j.path; });
        if(!jobs.length) { JQ.toast(L('No hay filas con código.', 'No rows with a code.')); return false; }
        var made = 0, memos = 0, chain = Promise.resolve(), errors = [];
        window.showSpinner();
        jobs.forEach(function(j) {
          chain = chain.then(function() {
            var existing = byPath(j.path);
            var tagP = existing ? Promise.resolve(existing.id) : createTag(j.path, j.desc).then(function(r) { made++; return r.id; });
            return tagP.then(function(id) {
              if(!j.memo) { return; }
              return window.postJSON('/api/project/' + window.project_id + '/memos', {title: L('Memo: ', 'Memo: ') + j.path, content: j.memo, document_id: null, tag_id: id}).then(function() { memos++; });
            });
          }).catch(function(e) { errors.push(j.path + ': ' + (e.message || e)); });
        });
        return chain.then(function() {
          window.hideSpinner(); window.loadMemos();
          JQ.toast(L('Importación terminada', 'Import finished'), made + L(' códigos nuevos, ', ' new codes, ') + memos + L(' memos', ' memos') + (errors.length ? '\n' + errors.slice(0, 4).join('\n') : ''), errors.length > 0);
          return true;
        });
      }}]});
  }

  var playerFor = null;
  function mountPlayer() {
    var host = window.document_contents, id = window.current_document;
    if(!host || id === null || id === undefined || !JQ.mediaOf) { return; }
    var m = JQ.mediaOf(id);
    var existing = host.querySelector('.jq-media-player');
    if(!m) { if(existing) { existing.remove(); } return; }
    if(existing && existing.getAttribute('data-doc') === String(id)) { return; }
    if(existing) { existing.remove(); }
    if(!host.querySelector('[id^="doc-offset-"]')) { return; }
    var src = JQ.url('/project/' + window.project_id + '/media/' + m.id);
    var el, kind = m.mimetype.split('/')[0];
    if(kind === 'image') { el = h('img', {src: src, alt: m.filename, class: 'jq-media-img'}); }
    else { el = h(kind === 'audio' ? 'audio' : 'video', {src: src, controls: 'controls', preload: 'metadata', class: 'jq-media-el'}); }
    var wrap = h('figure', {class: 'jq-media-player', 'data-doc': String(id), contenteditable: 'false'}, [el]);
    if(kind !== 'image') {
      wrap.appendChild(h('figcaption', {}, [
        h('button', {type: 'button', class: 'btn btn-sm btn-outline-primary', text: L('Memo en este momento', 'Memo at this moment'), onclick: function() { JQ.newMediaMemo(id, el.currentTime || 0); }}),
        h('small', {class: 'text-muted', text: ' ' + L('Haz clic en una marca [00:01:23] del texto para saltar a ese momento.', 'Click a [00:01:23] mark in the text to jump to that moment.')})
      ]));
    }
    host.insertBefore(wrap, host.firstChild);
    playerFor = el;
  }
  var mo = new MutationObserver(function() { window.requestAnimationFrame(mountPlayer); });
  document.addEventListener('click', function(e) {
    var u = e.target.closest ? e.target.closest('u') : null;
    if(!u || !playerFor || !window.document_contents.contains(u) || playerFor.tagName === 'IMG') { return; }
    var m = u.textContent.match(/^\[(\d+):(\d+)(?::(\d+))?\]$/);
    if(!m) { return; }
    var sec = m[3] !== undefined ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) : (+m[1]) * 60 + (+m[2]);
    playerFor.currentTime = sec; playerFor.play();
  });

  var exportMenu = function() {
    var base = '/project/' + window.project_id + '/export/codebook';
    return [
      {label: 'QDC (XML)', href: JQ.url(base + '.qdc')}, {label: 'Excel', href: JQ.url(base + '.xlsx')}, {label: 'CSV', href: JQ.url(base + '.csv')},
      {label: 'HTML', href: JQ.url(base + '.html')}, {label: 'DOCX', href: JQ.url(base + '.docx')}, {label: 'PDF', href: JQ.url(base + '.pdf')}
    ];
  };

  /* Para la cinta Análisis (misma lógica en todas las cintas: Crear → Ver → Buscar → Adicionales) */
  JQ.coding = {subcodeStats: subcodeStats, hasSubcodes: hasSubcodes, codeCloud: codeCloud};

  JQ.defineTab('tags', [
    /* Crear */
    {items: [{id: 'code-new', icon: 'fa-tag', es: 'Nuevo código', en: 'New code', primary: true, action: function() { window.createTag(); }}]},
    {stack: true, items: [
      {id: 'code-creative', icon: 'fa-project-diagram', es: 'Codificación axial (organizar categorías)', en: 'Axial coding (organise categories)', action: creativeCoding},
      {id: 'code-smart', icon: 'fa-lightbulb', es: 'Codificación abierta', en: 'Open coding', action: function() { JQ.smartCoding(); }}
    ]},
    /* Organizar */
    {stack: true, items: [
      {id: 'code-fav', icon: 'fa-star', es: 'Categorías centrales', en: 'Core categories', action: manageFavorites},
      {id: 'code-keys', icon: 'fa-keyboard', es: 'Accesos directos para códigos', en: 'Code shortcuts', action: shortcuts},
      {id: 'code-alias', icon: 'fa-tags', es: 'Alias de códigos', en: 'Code aliases', action: aliasTable}
    ]},
    /* Intercambiar */
    {stack: true, items: [
      {id: 'code-import', icon: 'fa-file-import', es: 'Importar libro de códigos', en: 'Import codebook', href: U.import_codebook, disabled: function() { return !U.import_codebook; }},
      {id: 'code-export', icon: 'fa-file-export', es: 'Exportar libro de códigos', en: 'Export codebook', menu: exportMenu},
      {id: 'code-excel', icon: 'fa-file-excel', es: 'Importar códigos y memos desde tabla Excel', en: 'Import codes and memos from Excel table', action: importExcel}
    ]}
  ]);

  var _updateTags = window.updateTagsList;
  window.updateTagsList = function() { _updateTags(); if(JQ.boardRefresh) { JQ.boardRefresh(); } JQ.refreshRibbon(); };
  var _updateDocs = window.updateDocumentsList;
  window.updateDocumentsList = function() { _updateDocs(); };
  $(function() {
    buildToolbar();
    var host = window.document_contents;
    if(host) { mo.observe(host, {childList: true}); }
    JQ.refreshRibbon();
  });
  X.onChange(function() { if(JQ.started) { JQ.refreshRibbon(); } });
})();
