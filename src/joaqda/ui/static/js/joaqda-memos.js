(function() {
  'use strict';
  var JQ = window.JQ, L = JQ.L, h = JQ.h, X = JQ.X;

  var KINDS = [
    ['free',       'fa-sticky-note', 'Memos teóricos', 'Theoretical memos'],
    ['code',       'fa-tag', 'Memos de categoría', 'Category memos'],
    ['inDocument', 'fa-highlighter', 'Memos de incidente', 'Incident memos'],
    ['multimedia', 'fa-film', 'Memos en-multimedia', 'Multimedia memos'],
    ['document',   'fa-file-alt', 'Memos de caso', 'Case memos'],
    ['docset',     'fa-folder', 'Memos de la muestra teórica', 'Theoretical sample memos'],
    ['tagset',     'fa-folder-open', 'Memos de la familia de códigos', 'Code family memos'],
    ['project',    'fa-bookmark', 'Memo integrador', 'Integrative memo']
  ];
  function kindLabel(k) { var e = KINDS.filter(function(x) { return x[0] === k; })[0]; return e ? L(e[2], e[3]) : k; }
  function kindIcon(k) { var e = KINDS.filter(function(x) { return x[0] === k; })[0]; return e ? e[1] : 'fa-sticky-note'; }

  var filter = null, needle = '';

  function meta(memo) { return (X.data && X.data.memoMeta[memo.id]) || null; }
  function kindOf(memo) {
    var m = meta(memo);
    if(m) { return m.kind; }
    if(memo.tag_id !== null && memo.tag_id !== undefined) { return 'code'; }
    if(memo.document_id !== null && memo.document_id !== undefined) { return 'document'; }
    return 'free';
  }
  JQ.memoKind = kindOf;
  function count(kind) {
    return Object.keys(window.memos || {}).filter(function(i) { return kindOf(window.memos[i]) === kind; }).length;
  }
  function allMemos() { return Object.keys(window.memos || {}).map(function(i) { return window.memos[i]; }); }

  function targetLabel(memo) {
    var m = meta(memo);
    if(m && m.kind === 'docset' && X.data) { var s = X.data.docsets.filter(function(x) { return x.id === m.setId; })[0]; return s ? s.name : null; }
    if(m && m.kind === 'tagset' && X.data) { var t = X.data.tagsets.filter(function(x) { return x.id === m.setId; })[0]; return t ? t.name : null; }
    if(memo.document_id !== null && ('' + memo.document_id) in documents) { return documents['' + memo.document_id].name; }
    if(memo.tag_id !== null && ('' + memo.tag_id) in tags) { return tags['' + memo.tag_id].path; }
    return null;
  }

  window.renderMemosList = function() {
    var list = JQ.$id('memos-list');
    if(!list) { return; }
    list.innerHTML = '';
    var body = list.parentNode;
    var fw = JQ.$id('jq-memo-search');
    if(!fw) {
      var inp = h('input', {type: 'search', class: 'jq-filter-input', autocomplete: 'off', spellcheck: 'false', id: 'jq-memo-search-in',
        placeholder: L('Filtrar memos', 'Filter memos'), 'aria-label': L('Filtrar memos', 'Filter memos')});
      inp.addEventListener('input', function() { needle = inp.value.trim().toLowerCase(); window.renderMemosList(); });
      fw = h('div', {id: 'jq-memo-search', class: 'jq-filter', role: 'search'}, [h('i', {class: 'fas fa-search', 'aria-hidden': 'true'}), inp]);
      body.insertBefore(fw, list);
    }
    var box = JQ.$id('jq-memo-filter');
    if(!box) { box = h('div', {id: 'jq-memo-filter', class: 'jq-memo-filter'}); body.insertBefore(box, list); }
    box.innerHTML = '';
    if(filter) {
      box.appendChild(h('span', {class: 'jq-chip'}, [h('i', {class: 'fas ' + kindIcon(filter), 'aria-hidden': 'true'}), ' ' + kindLabel(filter) + ' ',
        h('button', {type: 'button', class: 'jq-x', 'aria-label': L('Quitar filtro', 'Clear filter'), onclick: function() { filter = null; window.renderMemosList(); }}, '×')]));
    }
    var items = allMemos().filter(function(m) { return !filter || kindOf(m) === filter; })
      .filter(function(m) { return !needle || (m.title + ' ' + (m.content || '')).toLowerCase().indexOf(needle) !== -1; })
      .sort(function(a, b) { return a.updated < b.updated ? 1 : (a.updated > b.updated ? -1 : 0); });
    var cnt = JQ.$id('dock-count-memos'); if(cnt) { cnt.textContent = String(allMemos().length); }
    if(JQ.makeRoot) { JQ.makeRoot(list, 'memos', L('Memos', 'Memos'), 'fa-sticky-note', allMemos().length); }
    if(!items.length) {
      list.appendChild(h('li', {class: 'list-group-item disabled', style: 'font-style: oblique', text: (filter || needle) ? L('Ningún memo coincide.', 'No memo matches.') : L('Aún no hay memos.', 'No memos yet.')}));
    }
    items.forEach(function(memo) {
      var label = targetLabel(memo);
      list.appendChild(h('li', {class: 'list-group-item memo-item' + (window.current_memo === memo.id ? ' tag-current' : ''), 'data-memo-id': String(memo.id),
        tabindex: '0', onclick: function(e) { if(!e.target.closest('a')) { window.openMemo(memo); } }}, [
        h('div', {class: 'd-flex justify-content-between align-items-center'}, [
          h('i', {class: 'fas ' + kindIcon(kindOf(memo)) + ' jq-memo-ico', 'aria-hidden': 'true', title: kindLabel(kindOf(memo))}),
          h('a', {href: '#', class: 'memo-title', text: memo.title, onclick: function(e) { e.preventDefault(); window.openMemo(memo); }}),
          label ? h('span', {class: 'badge badge-secondary memo-link-badge', text: label}) : null])
      ]));
    });
    if(JQ.refreshRibbon) { JQ.refreshRibbon(); }
  };

  var _load = window.loadMemos;
  window.loadMemos = function() { return _load().then(function() { if(JQ.refreshRibbon) { JQ.refreshRibbon(); } }); };

  JQ.showMemos = function(kind) {
    filter = kind || null;
    if(window.JQ && JQ.showView) { JQ.showView('memos'); }
    if(window.jqOpenDock) { window.jqOpenDock('memos'); }
    window.renderMemosList();
  };

  window.newMemo = function() { window.openMemo(null, {kind: 'free'}); if(window.showSideTab) { window.showSideTab('memos'); } };

  function clock(sec) { return JQ_clock(sec); }
  function JQ_clock(s) { s = Math.round(s); var p = function(n) { return (n < 10 ? '0' : '') + n; }; return p(Math.floor(s / 3600)) + ':' + p(Math.floor(s / 60) % 60) + ':' + p(s % 60); }

  window.openMemo = function(memo, spec) {
    window.jqMemoDirty = false;
    spec = spec || {};
    var m = memo ? meta(memo) : null;
    var kind = memo ? kindOf(memo) : (spec.kind || 'free');
    var docId = memo ? memo.document_id : (spec.docId === undefined ? null : spec.docId);
    var tagId = memo ? memo.tag_id : (spec.tagId === undefined ? null : spec.tagId);
    var setId = memo ? (m ? m.setId : undefined) : spec.setId;
    var anchor = memo ? (m ? m.anchor : undefined) : spec.anchor;

    window.current_memo = memo ? memo.id : null;
    window.current_document = null; window.current_tag = null;
    [].forEach.call(document.getElementsByClassName('document-link-current'), function(l) { l.classList.remove('document-link-current'); });
    window.highlights = {};
    window.export_button.style.display = 'none';
    var host = window.document_contents;
    host.style.direction = 'ltr';
    host.innerHTML = '';
    if(JQ.clearDocFilter) { JQ.clearDocFilter(); }

    var title = JQ.input('text', memo ? memo.title : (spec.title || ''), {maxlength: 200, required: 'required', class: 'form-control memo-title-input', placeholder: L('Título del memo', 'Memo title')});
    var body = h('textarea', {class: 'form-control memo-body', rows: '16', placeholder: L('Escribe tu memo aquí…', 'Write your memo here…')});
    body.value = memo ? memo.content : (spec.content || '');

    var link = JQ.select([['', L('Sin vínculo', 'Not linked')]], '');
    if(kind === 'free' || kind === 'document' || kind === 'code') {
      var gd = h('optgroup', {label: L('Documentos', 'Documents')});
      Object.keys(documents).forEach(function(i) { gd.appendChild(h('option', {value: 'd' + i, text: documents[i].name})); });
      var gt = h('optgroup', {label: L('Códigos', 'Codes')});
      Object.keys(tags).map(function(i) { return [i, tags[i].path]; }).sort(function(a, b) { return a[1] < b[1] ? -1 : 1; })
        .forEach(function(p) { gt.appendChild(h('option', {value: 't' + p[0], text: p[1]})); });
      link.appendChild(gd); link.appendChild(gt);
      link.value = docId !== null && docId !== undefined ? 'd' + docId : (tagId !== null && tagId !== undefined ? 't' + tagId : '');
    }

    var info = [];
    info.push(h('span', {class: 'jq-chip'}, [h('i', {class: 'fas ' + kindIcon(kind), 'aria-hidden': 'true'}), ' ' + kindLabel(kind)]));
    if(kind === 'docset' || kind === 'tagset') {
      var sets = X.data ? (kind === 'docset' ? X.data.docsets : X.data.tagsets) : [];
      var sl = sets.filter(function(s) { return s.id === setId; })[0];
      info.push(h('span', {class: 'jq-chip', text: sl ? sl.name : L('(agrupación eliminada)', '(deleted set)')}));
    }
    if(kind === 'inDocument' || kind === 'multimedia') {
      var d = docId !== null ? documents['' + docId] : null;
      info.push(h('span', {class: 'jq-chip', text: d ? d.name : L('(documento eliminado)', '(deleted document)')}));
      if(kind === 'multimedia' && anchor) { info.push(h('span', {class: 'jq-chip', text: L('en ', 'at ') + clock(anchor[0])})); }
      if(kind === 'inDocument' && d) {
        info.push(h('button', {type: 'button', class: 'btn btn-sm btn-outline-primary', text: L('Ir al texto', 'Go to the text'), onclick: function() { JQ.gotoAnchor(docId, anchor); }}));
      }
    }

    var form = h('form', {class: 'memo-form'}, [h('div', {class: 'jq-memo-info'}, info), title]);
    if(kind === 'free' || kind === 'document' || kind === 'code') { form.appendChild(link); }
    form.appendChild(body);
    var dirty = false;
    var buttons = h('div', {class: 'memo-buttons'}, [
      h('button', {type: 'button', class: 'btn btn-outline-secondary memo-close', title: L('Cerrar memo (Esc)', 'Close memo (Esc)'), text: L('Cerrar', 'Close'), onclick: closeMemo}),
      h('button', {type: 'submit', class: 'btn btn-primary', text: L('Guardar memo', 'Save memo')})
    ]);
    function closeMemo() {
      if(dirty) {
        JQ.confirm(L('Cambios sin guardar', 'Unsaved changes'), L('Hay cambios sin guardar. ¿Cerrar el memo de todos modos?', 'There are unsaved changes. Close the memo anyway?'),
                   L('Cerrar sin guardar', 'Close without saving'), doClose, true);
        return;
      }
      doClose();
    }
    function doClose() {
      dirty = false; window.jqMemoDirty = false;
      window.current_memo = null;
      host.innerHTML = '';
      host.appendChild(h('p', {class: 'jq-empty', text: L('Abre un documento a la izquierda', 'Load a document on the left')}));
      window.renderMemosList();
    }
    if(memo) {
      buttons.appendChild(h('button', {type: 'button', class: 'btn btn-outline-danger', text: L('Eliminar memo', 'Delete memo'), onclick: function() {
        JQ.confirm(L('Eliminar memo', 'Delete memo'), L('¿Eliminar este memo?', 'Delete this memo?'), L('Eliminar', 'Delete'), function() {
        window.jqMemoDirty = false;
        window.deleteURL('/api/project/' + window.project_id + '/memo/' + memo.id).then(function() {
          delete window.memos[memo.id]; window.current_memo = null;
          host.innerHTML = '<p style="font-style: oblique; text-align: center;"></p>';
          host.firstChild.textContent = L('Memo eliminado.', 'Memo deleted.');
          var cleanup = (X.data && (X.data.memoMeta[memo.id] || X.data.projectMemo === memo.id)) ? X.update(function(dd) {
            delete dd.memoMeta[memo.id]; if(dd.projectMemo === memo.id) { dd.projectMemo = null; }
          }) : Promise.resolve();
          cleanup.then(window.renderMemosList);
        }, JQ.err(L('No se pudo eliminar el memo', 'Could not delete the memo')));
        }, true);
      }}));
    }
    form.appendChild(buttons);
    form.addEventListener('input', function() { dirty = true; window.jqMemoDirty = true; });
    form.addEventListener('keydown', function(e) { if(e.key === 'Escape') { e.preventDefault(); closeMemo(); } });

    form.addEventListener('submit', function(e) {
      e.preventDefault();
      var data = {title: title.value, content: body.value, document_id: docId, tag_id: tagId};
      if(kind === 'free' || kind === 'document' || kind === 'code') {
        data.document_id = link.value.charAt(0) === 'd' ? parseInt(link.value.substring(1), 10) : null;
        data.tag_id = link.value.charAt(0) === 't' ? parseInt(link.value.substring(1), 10) : null;
      }
      var req = memo ? window.patchJSON('/api/project/' + window.project_id + '/memo/' + memo.id, data)
                     : window.postJSON('/api/project/' + window.project_id + '/memos', data);
      req.then(function(saved) {
        dirty = false; window.jqMemoDirty = false;
        var id = saved ? saved.id : memo.id;
        var needsMeta = !memo && ['project', 'inDocument', 'multimedia', 'docset', 'tagset'].indexOf(kind) !== -1;
        var step = needsMeta ? X.update(function(dd) {
          var mm = {kind: kind};
          if(docId !== null && docId !== undefined) { mm.docId = docId; }
          if(setId !== undefined && setId !== null) { mm.setId = setId; }
          if(anchor) { mm.anchor = anchor; }
          dd.memoMeta[id] = mm;
          if(kind === 'project') { dd.projectMemo = id; }
        }) : Promise.resolve();
        return step.then(function() { return window.loadMemos(); }).then(function() { return id; });
      }).then(function(id) {
        window.openMemo(window.memos[id]);
        var ok = h('div', {class: 'alert alert-success memo-saved', text: L('Memo guardado.', 'Memo saved.')});
        host.insertBefore(ok, host.firstChild);
        window.setTimeout(function() { if(ok.parentNode) { ok.parentNode.removeChild(ok); } }, 2500);
      }).catch(JQ.err(L('No se pudo guardar el memo', 'Could not save the memo')));
    });

    host.appendChild(form);
    window.renderMemosList();
    title.focus();
  };

  JQ.openSetMemo = function(kind, setId) {
    var key = kind === 'doc' ? 'docset' : 'tagset';
    var existing = allMemos().filter(function(m) { var mm = meta(m); return mm && mm.kind === key && mm.setId === setId; })[0];
    if(existing) { window.openMemo(existing); return; }
    var sets = X.data ? (kind === 'doc' ? X.data.docsets : X.data.tagsets) : [];
    var s = sets.filter(function(x) { return x.id === setId; })[0];
    window.openMemo(null, {kind: key, setId: setId, title: L('Memo: ', 'Memo: ') + (s ? s.name : '')});
    if(window.showSideTab) { window.showSideTab('memos'); }
  };

  JQ.newInDocumentMemo = function() {
    var sel = window.describeSelection();
    if(window.current_document === null || window.current_document === undefined) { JQ.toast(L('Abre un documento y selecciona el pasaje para el memo.', 'Open a document and select the passage for the memo.')); return; }
    if(!sel) { JQ.toast(L('Selecciona primero el pasaje del texto.', 'Select the passage first.')); return; }
    var quote = window.getSelection().toString().replace(/\s+/g, ' ').trim();
    window.openMemo(null, {kind: 'inDocument', docId: window.current_document, anchor: sel,
      title: L('Memo: ', 'Memo: ') + quote.slice(0, 40), content: '«' + quote.slice(0, 300) + '»\n\n'});
    if(window.showSideTab) { window.showSideTab('memos'); }
  };

  JQ.newMediaMemo = function(docId, seconds) {
    window.openMemo(null, {kind: 'multimedia', docId: docId, anchor: [Math.round(seconds), Math.round(seconds)],
      title: L('Memo en ', 'Memo at ') + clock(seconds)});
    if(window.showSideTab) { window.showSideTab('memos'); }
  };

  JQ.gotoAnchor = function(docId, anchor) {
    var go = function() {
      window.setTimeout(function() {
        try {
          window.restoreSelection(anchor);
          var r = window.getSelection().getRangeAt(0);
          var el = r.startContainer.nodeType === 3 ? r.startContainer.parentNode : r.startContainer;
          el.scrollIntoView({block: 'center'});
        } catch(e) {   }
      }, 120);
    };
    if(window.current_document === docId) { go(); return; }
    window.loadDocument(docId);
    var tries = 0;
    var t = window.setInterval(function() {
      if(window.current_document === docId || ++tries > 40) { window.clearInterval(t); if(window.current_document === docId) { go(); } }
    }, 100);
  };

  function projectMemo() {
    var id = X.data ? X.data.projectMemo : null;
    if(id && window.memos && window.memos[id]) { window.openMemo(window.memos[id]); }
    else { window.openMemo(null, {kind: 'project', title: L('Memo integrador', 'Integrative memo')}); }
    if(window.showSideTab) { window.showSideTab('memos'); }
  }

  function overview() {
    var q = JQ.input('search', '', {placeholder: L('Filtrar por título, texto o vínculo…', 'Filter by title, text or link…')});
    var tb = h('tbody');
    var sort = {key: 'updated', dir: -1};
    function rows() {
      var needle = q.value.trim().toLowerCase();
      return allMemos().map(function(m) { return {m: m, kind: kindLabel(kindOf(m)), link: targetLabel(m) || '', text: m.content}; })
        .filter(function(r) { return !needle || (r.m.title + ' ' + r.text + ' ' + r.link + ' ' + r.kind).toLowerCase().indexOf(needle) !== -1; })
        .sort(function(a, b) {
          var av = sort.key === 'title' ? a.m.title : (sort.key === 'kind' ? a.kind : (sort.key === 'link' ? a.link : (sort.key === 'user' ? a.m.user : a.m.updated)));
          var bv = sort.key === 'title' ? b.m.title : (sort.key === 'kind' ? b.kind : (sort.key === 'link' ? b.link : (sort.key === 'user' ? b.m.user : b.m.updated)));
          return (av || '') < (bv || '') ? -sort.dir : ((av || '') > (bv || '') ? sort.dir : 0);
        });
    }
    var modal;
    function render() {
      tb.innerHTML = '';
      var r = rows();
      if(!r.length) { tb.appendChild(h('tr', {}, h('td', {colspan: '6', class: 'text-muted', text: L('Ningún memo coincide.', 'No memo matches.')}))); }
      r.forEach(function(x) {
        tb.appendChild(h('tr', {class: 'jq-row-link', tabindex: '0', onclick: function() { modal.close(); window.openMemo(x.m); if(window.showSideTab) { window.showSideTab('memos'); } },
          onkeydown: function(e) { if(e.key === 'Enter') { e.currentTarget.click(); } }}, [
          h('td', {}, [h('i', {class: 'fas ' + kindIcon(kindOf(x.m)), 'aria-hidden': 'true'}), ' ' + x.kind]),
          h('td', {}, h('strong', {text: x.m.title})),
          h('td', {text: x.link}), h('td', {text: x.m.user || ''}),
          h('td', {text: JQ.fmtDate ? JQ.fmtDate(x.m.updated) : x.m.updated}),
          h('td', {class: 'jq-ellipsis', text: x.text.slice(0, 100)})
        ]));
      });
    }
    var head = h('tr', {}, [['kind', L('Tipo', 'Kind')], ['title', L('Título', 'Title')], ['link', L('Vinculado a', 'Linked to')], ['user', L('Autor', 'Author')], ['updated', L('Modificado', 'Modified')], [null, L('Texto', 'Text')]]
      .map(function(c) { return h('th', {scope: 'col', class: c[0] ? 'jq-sortable' : null, onclick: c[0] ? function() {
        if(sort.key === c[0]) { sort.dir = -sort.dir; } else { sort.key = c[0]; sort.dir = 1; } render(); } : null}, c[1]); }));
    q.addEventListener('input', render);
    modal = JQ.modal({title: L('Vista general de memos', 'Memo overview'), size: 'xl',
      body: [q, h('div', {class: 'table-responsive mt-2'}, h('table', {class: 'table table-sm table-hover'}, [h('thead', {}, head), tb]))]});
    render();
  }

  function searchMemos() {
    var q = JQ.input('search', '', {placeholder: L('Buscar en títulos y textos de los memos…', 'Search memo titles and texts…')});
    var out = h('div', {class: 'jq-search-out'});
    var modal;
    function run() {
      var needle = q.value.trim().toLowerCase();
      out.innerHTML = '';
      if(needle.length < 2) { return; }
      var found = allMemos().filter(function(m) { return (m.title + '\n' + m.content).toLowerCase().indexOf(needle) !== -1; });
      out.appendChild(h('p', {class: 'text-muted', text: found.length + L(' memo(s) encontrados', ' memo(s) found')}));
      found.forEach(function(m) {
        var text = m.content, i = text.toLowerCase().indexOf(needle);
        var snippet = i === -1 ? text.slice(0, 120) : text.slice(Math.max(0, i - 50), i + needle.length + 70);
        var pos = snippet.toLowerCase().indexOf(needle);
        out.appendChild(h('a', {href: '#', class: 'jq-search-hit', onclick: function(e) { e.preventDefault(); modal.close(); window.openMemo(m); if(window.showSideTab) { window.showSideTab('memos'); } }}, [
          h('strong', {text: m.title}), ' ', h('small', {class: 'text-muted', text: kindLabel(kindOf(m))}), h('br'),
          pos === -1 ? snippet : [snippet.slice(0, pos), h('mark', {text: snippet.slice(pos, pos + needle.length)}), snippet.slice(pos + needle.length)]
        ]));
      });
    }
    q.addEventListener('input', run);
    modal = JQ.modal({title: L('Buscar en memos', 'Search in memos'), size: 'lg', body: [q, out]});
    $(modal.el).on('shown.bs.modal', function() { q.focus(); });
  }

  function kindTool(kind, icon, es, en) {
    return {id: 'memo-' + kind, icon: icon, es: es, en: en,
      disabled: function() { return count(kind) === 0; }, action: function() { JQ.showMemos(kind); }};
  }

  JQ.defineTab('memos', [
    /* Crear */
    {items: [{id: 'memo-new', icon: 'fa-sticky-note', es: 'Nuevo memo libre', en: 'New free memo', primary: true, action: function() { window.newMemo(); }}]},
    {items: [{id: 'memo-project', icon: 'fa-bookmark', es: 'Memo integrador', en: 'Integrative memo', action: projectMemo}]},
    /* Ver */
    {items: [
      {id: 'memo-all', icon: 'fa-layer-group', es: 'Todos los memos', en: 'All memos', action: function() { JQ.showMemos(null); }},
      {id: 'memo-overview', icon: 'fa-table', es: 'Vista general de memos', en: 'Memo overview', action: overview}
    ]},
    {items: [
      kindTool('free', 'fa-sticky-note', 'Memos teóricos', 'Theoretical memos'),
      kindTool('code', 'fa-tag', 'Memos de categoría', 'Category memos'),
      kindTool('inDocument', 'fa-highlighter', 'Memos de incidente', 'Incident memos'),
      kindTool('multimedia', 'fa-film', 'Memos en-multimedia', 'Multimedia memos'),
      kindTool('document', 'fa-file-alt', 'Memos de caso', 'Case memos'),
      {id: 'memo-sets', wide: true, icon: 'fa-folder', es: 'Muestras teóricas y sus memos', en: 'Document sets and document set memos',
       disabled: function() { return count('docset') === 0; }, action: function() { JQ.showMemos('docset'); }},
      kindTool('tagset', 'fa-folder-open', 'Memos de la familia de códigos', 'Code family memos')
    ]},
    /* Buscar */
    {items: [{id: 'memo-search', icon: 'fa-search', es: 'Buscar en memos', en: 'Search in memos', action: searchMemos}]}
  ]);

  X.onChange(function() { if(JQ.started) { window.renderMemosList(); } });
  $(function() { window.renderMemosList(); });
})();


/* Avisa antes de cerrar la pestaña o la ventana con un memo sin guardar */
window.addEventListener('beforeunload', function(e) {
  if(window.jqMemoDirty) { e.preventDefault(); e.returnValue = ''; return ''; }
});
