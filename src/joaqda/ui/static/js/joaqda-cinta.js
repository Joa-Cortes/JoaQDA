(function() {
  'use strict';

  var JQ = window.JQ = window.JQ || {};
  var ES = /^es/.test(typeof lang === 'string' ? lang : 'es');
  JQ.ES = ES;
  JQ.L = function(es, en) { return ES ? es : en; };
  var L = JQ.L;

  function $id(i) { return document.getElementById(i); }
  JQ.$id = $id;
  var esc = JQ.esc = function(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };

  var h = JQ.h = function(tag, attrs, kids) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function(k) {
      var v = attrs[k];
      if(v === null || v === undefined || v === false) { return; }
      if(k === 'class') { el.className = v; }
      else if(k.indexOf('on') === 0) { el.addEventListener(k.substring(2), v); }
      else if(k === 'unsafeHtml') { el.innerHTML = v; }
      else if(k === 'text') { el.textContent = v; }
      else { el.setAttribute(k, v === true ? '' : v); }
    });
    (kids === undefined ? [] : [].concat(kids)).forEach(function(c) {
      if(c === null || c === undefined || c === false) { return; }
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  };

  function store(k, v) {
    try {
      if(v === undefined) { return window.localStorage.getItem(k); }
      window.localStorage.setItem(k, v);
    } catch(e) {   }
    return null;
  }
  function loadJSON(key, fallback) {
    try { var v = JSON.parse(store(key) || 'null'); return v === null ? fallback : v; }
    catch(e) { return fallback; }
  }
  JQ.store = store; JQ.loadJSON = loadJSON;

  JQ.toast = function(msg, detail, isError) {
    if(window.jqToast) {
      window.jqToast(msg, isError ? {error: true, detail: detail} : {detail: detail});
    } else { window.alert(msg + (detail ? '\n\n' + detail : '')); }
  };
  JQ.err = function(msg) {
    return function(e) { JQ.toast(msg, String(e && e.message ? e.message : e), true); };
  };

  var openMenuEl = null;
  function closeMenu() {
    if(openMenuEl) { openMenuEl.remove(); openMenuEl = null; }
  }
  document.addEventListener('click', function(e) {
    if(openMenuEl && !openMenuEl.contains(e.target) && !e.target.closest('[data-jq-menu]')) { closeMenu(); }
  });
  document.addEventListener('keydown', function(e) { if(e.key === 'Escape') { closeMenu(); } });
  window.addEventListener('resize', closeMenu);

  JQ.menu = function(anchor, items) {
    closeMenu();
    var m = h('div', {class: 'jq-menu', role: 'menu'});
    items.forEach(function(it) {
      if(it.sep) { m.appendChild(h('div', {class: 'jq-menu-sep', role: 'separator'})); return; }
      if(it.header) { m.appendChild(h('div', {class: 'jq-menu-head', role: 'presentation', text: it.header, title: it.header})); return; }
      var attrs = {
        class: 'jq-menu-item' + (it.disabled ? ' is-disabled' : '') + (it.danger ? ' is-danger' : ''), role: 'menuitem',
        href: it.href || '#', 'aria-disabled': it.disabled ? 'true' : null,
        onkeydown: function(e) { if(e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } },
        onclick: function(e) {
          if(it.disabled) { e.preventDefault(); return; }
          if(!it.href) { e.preventDefault(); }
          closeMenu();
          if(it.action) { it.action(); }
        }
      };
      m.appendChild(h('a', attrs, [
        h('i', {class: 'fas ' + (it.checked ? 'fa-check' : (it.icon || 'fa-fw')), 'aria-hidden': 'true'}),
        h('span', {text: it.label})
      ]));
    });
    m.addEventListener('mousedown', function(e) { e.preventDefault(); });
    document.body.appendChild(m);
    var r = anchor.getBoundingClientRect();
    m.style.top = Math.min(r.bottom + 2, window.innerHeight - m.offsetHeight - 8) + 'px';
    m.style.left = Math.max(4, Math.min(r.left, window.innerWidth - m.offsetWidth - 8)) + 'px';
    openMenuEl = m;
    var first = m.querySelector('.jq-menu-item:not(.is-disabled)');
    if(first) { first.focus(); }
    m.addEventListener('keydown', function(e) {
      var els = [].slice.call(m.querySelectorAll('.jq-menu-item:not(.is-disabled)'));
      var i = els.indexOf(document.activeElement);
      if(e.key === 'ArrowDown') { e.preventDefault(); els[(i + 1) % els.length].focus(); }
      else if(e.key === 'ArrowUp') { e.preventDefault(); els[(i - 1 + els.length) % els.length].focus(); }
    });
  };

  /* Abre un menú en el punto del clic derecho (o, con teclado, bajo el elemento enfocado). */
  JQ.menuAt = function(ev, items) {
    var x = ev.clientX, y = ev.clientY;
    JQ.menu({getBoundingClientRect: function() { return {left: x, right: x, top: y, bottom: y, width: 0, height: 0}; }}, items);
  };
  JQ.menuAtEl = function(el, items) {
    var r = el.getBoundingClientRect();
    JQ.menuAt({clientX: r.left + 12, clientY: r.bottom}, items);
  };

  JQ.modal = function(o) {
    var footer = h('div', {class: 'modal-footer'});
    var el = h('div', {class: 'modal jq-dialog', tabindex: '-1', role: 'dialog', 'aria-label': o.title}, [
      h('div', {class: 'modal-dialog modal-dialog-centered modal-dialog-scrollable' + (o.size ? ' modal-' + o.size : ''), role: 'document'}, [
        h('div', {class: 'modal-content'}, [
          h('div', {class: 'modal-header'}, [
            h('h5', {class: 'modal-title'}, [o.icon ? h('span', {class: 'jq-dlg-ico'}, [h('i', {class: 'fas ' + o.icon})]) : null, o.title]),
            h('button', {type: 'button', class: 'close', 'data-dismiss': 'modal', 'aria-label': L('Cerrar', 'Close'), unsafeHtml: '<span aria-hidden="true">&times;</span>'})
          ]),
          h('div', {class: 'modal-body'}, [o.lead ? h('p', {class: 'jq-lead', text: o.lead}) : null].concat(o.body)),
          footer
        ])
      ])
    ]);
    var api = {el: el, body: el.querySelector('.modal-body'), footer: footer,
               close: function() { $(el).modal('hide'); }};
    (o.buttons === undefined ? [{label: L('Cerrar', 'Close')}] : o.buttons).forEach(function(b) {
      var btn = h('button', {
        type: 'button',
        class: 'btn ' + (b.primary ? 'btn-primary' : (b.danger ? 'btn-danger' : 'btn-secondary')),
        text: b.label,
        onclick: function() {
          var r = b.onClick ? b.onClick(api) : undefined;
          if(r === false) { return; }
          if(r && typeof r.then === 'function') {
            btn.disabled = true;
            r.then(function(keep) { btn.disabled = false; if(keep !== false) { api.close(); } },
                   function() { btn.disabled = false; });
          } else { api.close(); }
        }
      });
      b.el = btn;
      footer.appendChild(btn);
    });
    document.body.appendChild(el);
    $(el).on('hidden.bs.modal', function() { el.remove(); if(o.onClose) { o.onClose(); } });
    $(el).modal('show');
    return api;
  };

  JQ.points = function(items) {
    return h('ul', {class: 'jq-points'}, items.map(function(it) {
      return h('li', {}, [h('i', {class: 'fas ' + it[0]}), h('span', {text: it[1]})]);
    }));
  };
  JQ.note = function(text) { return h('div', {class: 'jq-note', text: text}); };
  JQ.fileDrop = function(input, label) {
    var name = h('span', {class: 'jq-drop-name', text: label});
    var box = h('div', {class: 'jq-drop', tabindex: '0', role: 'button', onclick: function() { input.click(); },
      onkeydown: function(e) { if(e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } },
      ondragover: function(e) { e.preventDefault(); box.classList.add('is-over'); },
      ondragleave: function() { box.classList.remove('is-over'); },
      ondrop: function(e) { e.preventDefault(); box.classList.remove('is-over');
        if(e.dataTransfer.files.length) { input.files = e.dataTransfer.files; input.dispatchEvent(new Event('change')); } }
    }, [h('div', {}, [h('i', {class: 'fas fa-file-import fa-lg'})]), name]);
    input.style.display = 'none';
    input.addEventListener('change', function() {
      name.textContent = input.files[0] ? input.files[0].name : label;
      box.classList.toggle('has-file', !!input.files[0]);
    });
    box.appendChild(input);
    return box;
  };
  JQ.field = function(label, control, hint) {
    var id = 'jqf-' + Math.random().toString(36).slice(2, 8);
    control.id = control.id || id;
    return h('div', {class: 'form-group'}, [
      h('label', {for: control.id, text: label}), control,
      hint ? h('small', {class: 'form-text text-muted', text: hint}) : null
    ]);
  };
  JQ.input = function(type, value, attrs) {
    var a = Object.assign({type: type, class: 'form-control', value: value || ''}, attrs || {});
    return h('input', a);
  };
  JQ.select = function(options, value) {
    var s = h('select', {class: 'form-control'});
    options.forEach(function(o) {
      var opt = h('option', {value: o[0], text: o[1]});
      if(String(o[0]) === String(value)) { opt.selected = true; }
      s.appendChild(opt);
    });
    return s;
  };

  JQ.confirm = function(title, message, okLabel, onOk, danger) {
    return JQ.modal({
      title: title, body: h('p', {text: message}),
      buttons: [{label: L('Cancelar', 'Cancel')},
                {label: okLabel, primary: !danger, danger: !!danger, onClick: onOk}]
    });
  };

  var pid = function() { return window.project_id; };
  var api = JQ.api = function(path) { return '/api/project/' + pid() + path; };
  JQ.url = function(path) { return window.base_path + path; };

  JQ.putJSON = function(url, data) {
    var xsrf = getCookie('_xsrf');
    return fetch(window.base_path + url + '?' + (xsrf !== undefined ? '_xsrf=' + encodeURIComponent(xsrf) : ''), {
      credentials: 'same-origin', mode: 'same-origin', cache: 'no-cache', redirect: 'error',
      method: 'PUT', headers: {'Content-Type': 'application/json; charset=utf-8'},
      body: JSON.stringify(data)
    }).then(function(r) {
      return r.json().catch(function() { return {}; }).then(function(j) { return {status: r.status, json: j}; });
    });
  };

  JQ.postForm = function(path, form, onProgress) {
    return new Promise(function(resolve, reject) {
      form.append('_xsrf', getCookie('_xsrf'));
      var xhr = new XMLHttpRequest();
      xhr.responseType = 'json';
      xhr.open('POST', window.base_path + path);
      if(onProgress && xhr.upload) {
        xhr.upload.onprogress = function(e) { if(e.lengthComputable) { onProgress(e.loaded / e.total); } };
      }
      xhr.onload = function() {
        if(xhr.status === 200) { resolve(xhr.response || {}); }
        else {
          var msg = (xhr.response && xhr.response.error) || ('Status ' + xhr.status);
          reject(new Error(msg));
        }
      };
      xhr.onerror = function() { reject(new Error(L('Error de red', 'Network error'))); };
      xhr.send(form);
    });
  };

  JQ.addHtmlDocument = function(name, html, description) {
    var f = new FormData();
    f.append('name', String(name).slice(0, 100) || 'Documento');
    f.append('description', description || '');
    f.append('text_direction', 'LEFT_TO_RIGHT');
    f.append('file', new Blob(['<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>' + html + '</body></html>'],
                              {type: 'text/html'}), 'documento.html');
    return JQ.postForm('/api/project/' + pid() + '/document/new', f);
  };

  var X = JQ.X = {data: null, version: 0, ready: null, listeners: []};
  function blank() {
    return {v: 1, favorites: [], aliases: {}, shortcuts: {}, docsets: [], tagsets: [], memoMeta: {},
            logbook: [], external: [], projectMemo: null,
            variables: {doc: {defs: [], values: {}}, code: {defs: [], values: {}}}};
  }
  function normalize(d) {
    var b = blank();
    Object.keys(b).forEach(function(k) { if(d && d[k] !== undefined) { b[k] = d[k]; } });
    return b;
  }
  X.ready = getJSON('/api/project/' + pid() + '/extras').then(function(r) {
    X.data = normalize(r.data); X.version = r.version; changed();
  }).catch(function(e) {
    X.data = blank(); X.version = 0;
    console.error('Could not load the project extras', e);
  });
  function changed() { X.listeners.forEach(function(f) { try { f(); } catch(e) { console.error(e); } }); }
  X.onChange = function(f) { X.listeners.push(f); };

  X.update = function(mutator) {
    function attempt(retry) {
      mutator(X.data);
      return JQ.putJSON('/api/project/' + pid() + '/extras', {version: X.version, data: X.data}).then(function(r) {
        if(r.status === 200) { X.version = r.json.version; changed(); return X.data; }
        if(r.status === 409 && retry) { X.data = normalize(r.json.data); X.version = r.json.version; return attempt(false); }
        throw new Error(r.json.error || ('Status ' + r.status));
      });
    }
    return X.ready.then(function() { return attempt(true); });
  };
  X.nextId = function(list) {
    return list.reduce(function(m, e) { return Math.max(m, e.id); }, 0) + 1;
  };

  var actKey = 'jq-active-' + pid();
  var act = JQ.act = Object.assign({docs: {}, tags: {}, op: 'or'}, loadJSON(actKey, {}));
  function saveAct() { store(actKey, JSON.stringify(act)); }
  JQ.activeDocIds = function() {
    return Object.keys(act.docs).filter(function(k) { return act.docs[k] && documents[k]; }).map(Number);
  };
  JQ.activeTagIds = function() {
    return Object.keys(act.tags).filter(function(k) { return act.tags[k] && tags[k]; }).map(Number);
  };
  JQ.setActive = function(kind, id, on) {
    act[kind][id] = !!on; saveAct();
    var el = document.querySelector('input.jq-act[data-kind="' + kind + '"][data-id="' + id + '"]');
    if(el) { el.checked = !!on; }
    JQ.afterStateChange();
  };
  JQ.setAllActive = function(kind, on, ids) {
    var all = ids || Object.keys(kind === 'docs' ? documents : tags);
    all.forEach(function(id) { act[kind][id] = !!on; });
    saveAct(); decorateLists(); JQ.afterStateChange();
  };
  JQ.afterStateChange = function() {
    if(JQ.refreshRibbon) { JQ.refreshRibbon(); }
    if(window.jqRefreshStatus) { window.jqRefreshStatus(); }
  };

  var docFilter = null;
  var baseQuery = window.tagFilterQuery;
  window.tagFilterQuery = function() {
    var q = baseQuery();
    if(docFilter && docFilter.length) { docFilter.forEach(function(id) { q += '&doc=' + id; }); }
    return q;
  };
  JQ.clearDocFilter = function() { docFilter = null; };
  JQ.setDocFilter = function(ids) { docFilter = ids && ids.length && ids.length < Object.keys(documents).length ? ids : null; };
  var _loadDocument = window.loadDocument;
  window.loadDocument = function(id) { docFilter = null; _loadDocument(id); };

  JQ.retrieve = function(opts) {
    opts = opts || {};
    var tg = opts.tagIds || JQ.activeTagIds();
    var docs = opts.docIds || JQ.activeDocIds();
    if(!tg.length && !docs.length) {
      JQ.toast(L('Activa documentos y/o códigos (casillas de las listas) para recuperar incidentes.',
                 'Activate documents and/or codes (checkboxes in the lists) to retrieve incidents.'));
      return;
    }
    var paths = tg.map(function(i) { return tags[i].path; });
    window.tag_filter = {and: [], or: [], not: []};
    if(paths.length) { window.tag_filter[act.op === 'and' ? 'and' : 'or'] = paths; }
    docFilter = docs.length && docs.length < Object.keys(documents).length ? docs : null;
    var url = window.base_path + '/project/' + pid() + '/highlights/';
    window.history.pushState({tag_path: ''}, 'Highlights', url);
    window.loadTag('');
    if(window.jqSaved) {
      window.jqSaved(L('Incidentes recuperados', 'Retrieved incidents') + ' · ' +
        (paths.length ? paths.length + ' ' + L('códigos', 'codes') + ' (' + (act.op === 'and' ? 'Y' : 'O') + ')' : L('todos los códigos', 'all codes')) +
        ' · ' + (docFilter ? docs.length : Object.keys(documents).length) + ' ' + L('documentos', 'documents'));
    }
  };

  var panes = JQ.panes = {};
  var toolRegistry = [];
  var appendTabs = {project: true};            /* pestañas nativas: se añaden grupos sin borrar lo que ya tienen */
  JQ.defineTab = function(name, groups) { panes[name] = groups; };

  function toolLabel(t) { return ES ? t.es : t.en; }

  function buildTool(t, mini) {
    var cls = mini ? 'jq-mini' : 'jq-tool' + (t.primary ? ' jq-tool-primary' : '') + (t.wide ? ' jq-tool-wide' : '');
    var a = h('a', {
      class: cls, href: t.href || '#', role: 'button', id: t.id ? 'jqt-' + t.id : null,
      title: t.hint ? (ES ? t.hint[0] : t.hint[1]) : toolLabel(t),
      'data-jq-menu': t.menu ? '1' : null,
      'aria-haspopup': t.menu ? 'true' : null
    }, [
      h('i', {class: 'fas ' + t.icon, 'aria-hidden': 'true'}),
      h('span', {text: toolLabel(t)}),
      t.menu ? h('i', {class: 'fas fa-caret-down jq-caret', 'aria-hidden': 'true'}) : null
    ]);
    a.addEventListener('click', function(e) {
      if(a.classList.contains('is-disabled')) { e.preventDefault(); return; }
      if(!t.href) { e.preventDefault(); }
      if(t.menu) { JQ.menu(a, typeof t.menu === 'function' ? t.menu() : t.menu); }
      else if(t.action) { t.action(a); }
    });
    a.addEventListener('keydown', function(e) {
      if(e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); a.click(); }
    });
    t._el = a;
    toolRegistry.push(t);
    return a;
  }

  JQ.refreshRibbon = function() {
    toolRegistry.forEach(function(t) {
      if(!t._el) { return; }
      var off = t.disabled ? !!t.disabled() : false;
      t._el.classList.toggle('is-disabled', off);
      t._el.setAttribute('aria-disabled', off ? 'true' : 'false');
      if(t.pressed) {
        var on = !!t.pressed();
        t._el.classList.toggle('is-pressed', on);
        t._el.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    });
  };

  function addScrollArrows() {
    var body = document.querySelector('.jq-ribbon-body'), scroller = document.querySelector('.jq-ribbon-panes');
    if(!body || !scroller || body.querySelector('.jq-scroll-btn')) { return; }
    var left = h('button', {type: 'button', class: 'jq-scroll-btn jq-scroll-left', 'aria-label': L('Ver herramientas anteriores', 'Show previous tools'), hidden: true,
      onclick: function() { scroller.scrollBy({left: -320, behavior: 'smooth'}); }}, h('i', {class: 'fas fa-chevron-left', 'aria-hidden': 'true'}));
    var right = h('button', {type: 'button', class: 'jq-scroll-btn jq-scroll-right', 'aria-label': L('Ver más herramientas', 'Show more tools'), hidden: true,
      onclick: function() { scroller.scrollBy({left: 320, behavior: 'smooth'}); }}, h('i', {class: 'fas fa-chevron-right', 'aria-hidden': 'true'}));
    body.appendChild(left); body.appendChild(right);
    function update() {
      left.hidden = scroller.scrollLeft < 4;
      right.hidden = scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 4;
    }
    scroller.addEventListener('scroll', update, {passive: true});
    scroller.addEventListener('wheel', function(e) {
      if(Math.abs(e.deltaY) > Math.abs(e.deltaX) && scroller.scrollWidth > scroller.clientWidth) { scroller.scrollLeft += e.deltaY; e.preventDefault(); }
    }, {passive: false});
    window.addEventListener('resize', update);
    if(window.ResizeObserver) { new ResizeObserver(update).observe(scroller); }
    document.addEventListener('click', function(e) { if(e.target.closest('.jq-rtab')) { scroller.scrollLeft = 0; window.setTimeout(update, 60); } });
    JQ.updateRibbonArrows = update;
    update();
  }

  function renderRibbon() {
    toolRegistry.length = 0;
    Object.keys(panes).forEach(function(name) {
      var pane = $id('ribbon-' + name);
      if(!pane) { return; }
      if(!appendTabs[name]) { pane.innerHTML = ''; }
      [].forEach.call(pane.querySelectorAll('.jq-group[data-jq]'), function(n) { n.remove(); });
      panes[name].forEach(function(g) {
        var inner = h('div', {class: 'jq-tools' + (g.stack ? ' jq-stack' : '')},
                      g.items.map(function(t) { return buildTool(t, g.stack); }));
        var sec = h('section', {class: 'jq-group', 'data-jq': '1',
          'aria-label': g.items.map(function(t) { return toolLabel(t); }).join(', ')}, [inner]);
        var danger = appendTabs[name] ? pane.querySelector('.jq-group-danger') : null;
        if(danger) { pane.insertBefore(sec, danger); } else { pane.appendChild(sec); }
      });
    });
    addScrollArrows();
    JQ.refreshRibbon();
    if(JQ.updateRibbonArrows) { JQ.updateRibbonArrows(); }
  }
  JQ.renderRibbon = renderRibbon;

  var viewKey = 'jq-view-' + pid();
  var view = Object.assign({documents: true, tags: true, memos: true, reader: true}, loadJSON(viewKey, {}));
  JQ.view = view;
  function applyView() {
    var d = $id('documents'), t = $id('tags'), m = $id('memos'), side = $id('jq-side');
    var reader = document.querySelector('.jq-reader');
    var splitDT = $id('split-docs-tags'), splitTM = $id('split-tags-memos'), splitSR = $id('split-side-reader');
    if(d) { d.classList.toggle('jq-hidden', !view.documents); }
    if(t) { t.classList.toggle('jq-hidden', !view.tags); }
    if(m) { m.classList.toggle('jq-hidden', !view.memos); }
    if(reader) { reader.classList.toggle('jq-hidden', !view.reader); }
    var sideShown = view.documents || view.tags || view.memos;
    if(side) { side.classList.toggle('jq-hidden', !sideShown && view.reader); }
    if(side) { side.classList.toggle('jq-side-wide', !view.reader); }
    if(splitDT) { splitDT.classList.toggle('jq-hidden', !(view.documents && view.tags)); }
    if(splitTM) { splitTM.classList.toggle('jq-hidden', !(view.tags && view.memos)); }
    if(splitSR) { splitSR.classList.toggle('jq-hidden', !(view.reader && sideShown)); }
    JQ.refreshRibbon();
  }
  JQ.toggleView = function(name) {
    view[name] = !view[name];
    if(!view.documents && !view.tags && !view.memos && !view.reader) { view.reader = true; }
    store(viewKey, JSON.stringify(view)); applyView();
  };
  JQ.showView = function(name) {
    if(view[name]) { return; }
    view[name] = true; store(viewKey, JSON.stringify(view)); applyView();
  };
  JQ.setLayout = function(name) {
    var presets = {
      all: {documents: true, tags: true, memos: true, reader: true},
      reader: {documents: false, tags: false, memos: false, reader: true},
      docs: {documents: true, tags: false, memos: false, reader: true},
      codes: {documents: false, tags: true, memos: false, reader: true},
      side: {documents: true, tags: true, memos: true, reader: false}
    };
    Object.assign(view, presets[name]);
    store(viewKey, JSON.stringify(view)); applyView();
  };

  function checkbox(kind, id) {
    return h('input', {
      type: 'checkbox', class: 'jq-act', 'data-kind': kind, 'data-id': id,
      title: L('Activar', 'Activate'), 'aria-label': L('Activar', 'Activate'),
      checked: act[kind][id] ? true : null,
      onchange: function(e) { JQ.setActive(kind, id, e.target.checked); },
      onclick: function(e) { e.stopPropagation(); }
    });
  }

  function aliasOf(id) { return X.data && X.data.aliases[id]; }

  function decorateLists() {
    var docList = $id('documents-list'), tagList = $id('tags-list');
    if(docList) {
      [].forEach.call(docList.querySelectorAll('li.document-link'), function(li) {
        if(li.querySelector('.jq-act')) { return; }
        var id = parseInt(li.id.replace('document-link-', ''), 10);
        var row = li.firstElementChild;
        if(row) { row.insertBefore(checkbox('docs', id), row.firstChild); }
        var media = JQ.mediaOf && JQ.mediaOf(id);
        if(media && row) {
          var a = row.querySelector('.document-link-a');
          if(a) { a.insertBefore(h('i', {class: 'fas fa-' + (media.mimetype.indexOf('image') === 0 ? 'image' : (media.mimetype.indexOf('audio') === 0 ? 'headphones' : 'film')) + ' jq-media-ico', 'aria-hidden': 'true'}), a.firstChild); }
        }
      });
    }
    if(tagList) {
      [].forEach.call(tagList.querySelectorAll('li.jq-tag-row'), function(li) {
        if(li.querySelector('.jq-act')) { return; }
        var link = li.querySelector('a[id^="tag-link-"]');
        if(!link) { return; }
        var id = parseInt(link.id.replace('tag-link-', ''), 10);
        var twisty = li.querySelector('.jq-twisty, .jq-twisty-spacer');
        li.insertBefore(checkbox('tags', id), twisty ? twisty.nextSibling : li.firstChild);
        var al = aliasOf(id);
        if(al) { link.parentNode.insertBefore(h('small', {class: 'jq-alias', text: al}), link.nextSibling); }
        var fav = X.data && X.data.favorites.indexOf(id) !== -1;
        var star = h('button', {
          type: 'button', class: 'jq-star' + (fav ? ' is-on' : ''),
          title: fav ? L('Quitar de categorías centrales', 'Remove from core categories') : L('Marcar como categoría central', 'Mark as core category'),
          'aria-pressed': fav ? 'true' : 'false',
          onclick: function(e) { e.stopPropagation(); JQ.toggleFavorite(id); }
        }, h('i', {class: (fav ? 'fas' : 'far') + ' fa-star', 'aria-hidden': 'true'}));
        li.insertBefore(star, li.querySelector('.badge'));
      });
    }
    renderSets('doc'); renderSets('tag');
    if(JQ.refreshRibbon) { JQ.refreshRibbon(); }
  }
  JQ.decorateLists = decorateLists;

  var _updateDocs = window.updateDocumentsList;
  window.updateDocumentsList = function() { _updateDocs(); decorateLists(); };
  var _updateTags = window.updateTagsList;
  window.updateTagsList = function() { _updateTags(); decorateLists(); };
  X.onChange(function() { if(JQ.started) { JQ.refreshRibbon(); window.updateTagsList(); } });

  JQ.toggleFavorite = function(tagId) {
    return X.update(function(d) {
      var i = d.favorites.indexOf(tagId);
      if(i === -1) { d.favorites.push(tagId); } else { d.favorites.splice(i, 1); }
    }).catch(JQ.err(L('No se pudo guardar la categoría central', 'Could not save the core category')));
  };
  JQ.favoriteTags = function() {
    return (X.data ? X.data.favorites : []).filter(function(id) { return tags[id]; }).map(function(id) { return tags[id]; });
  };

  var setOpen = loadJSON('jq-setopen-' + pid(), {});
  function setList(kind) { return X.data ? (kind === 'doc' ? X.data.docsets : X.data.tagsets) : []; }
  function members(kind, s) { return kind === 'doc' ? s.docs : s.tags; }
  JQ.sets = {list: setList, members: members};

  function renderSets(kind) {
    var host = $id(kind === 'doc' ? 'dock-body-documents' : 'dock-body-tags');
    if(!host) { return; }
    var box = host.querySelector('.jq-sets');
    if(!box) { box = h('div', {class: 'jq-sets'}); host.appendChild(box); }
    box.innerHTML = '';
    var list = setList(kind);
    var objs = kind === 'doc' ? documents : tags;
    var emptyHint = kind === 'doc'
      ? L('Agrupa datos en muestras teóricas para activarlos juntos.', 'Group data into theoretical samples to activate them together.')
      : L('Agrupa códigos en familias para activarlos juntos.', 'Group codes into families to activate them together.');
    box.appendChild(h('div', {class: 'jq-sets-head', title: list.length ? '' : emptyHint}, [
      h('span', {class: 'jq-sets-title'}, [h('i', {class: 'fas fa-folder-open', 'aria-hidden': 'true'}), ' ' + L('Muestras y familias', 'Samples and families')]),
      h('button', {type: 'button', class: 'jq-dock-btn', title: L('Nueva agrupación', 'New group'), 'aria-label': L('Nueva agrupación', 'New group'),
        onclick: function() { JQ.editSet(kind, null); }}, h('i', {class: 'fas fa-plus', 'aria-hidden': 'true'}))
    ]));
    if(!list.length) { box.classList.add('is-empty'); return; }
    box.classList.remove('is-empty');
    list.forEach(function(s) {
      var key = kind + s.id, open = !!setOpen[key];
      var ids = members(kind, s).filter(function(i) { return objs[i]; });
      var head = h('div', {class: 'jq-set-row'}, [
        h('button', {type: 'button', class: 'jq-twisty', 'aria-expanded': open ? 'true' : 'false', 'aria-label': open ? L('Contraer', 'Collapse') : L('Expandir', 'Expand'),
          onclick: function() { setOpen[key] = !open; store('jq-setopen-' + pid(), JSON.stringify(setOpen)); renderSets(kind); }}),
        h('span', {class: 'jq-set-name', text: s.name}),
        h('span', {class: 'badge badge-secondary badge-pill', text: ids.length}),
        h('button', {type: 'button', class: 'jq-dock-btn', title: L('Opciones de la agrupación', 'Group options'), 'aria-haspopup': 'true', 'data-jq-menu': '1',
          onclick: function(e) { JQ.menu(e.currentTarget, setMenu(kind, s)); }}, h('i', {class: 'fas fa-ellipsis-h', 'aria-hidden': 'true'}))
      ]);
      head.addEventListener('contextmenu', function(e) { e.preventDefault(); JQ.menuAt(e, setMenu(kind, s)); });
      box.appendChild(head);
      if(open) {
        ids.forEach(function(i) {
          var o = objs[i];
          var open1 = function() { if(kind === 'doc') { window.loadDocument(o.id); } else { window.loadTag(o.path); } };
          var mem = h('div', {class: 'jq-set-member'}, [
            h('a', {href: '#', text: kind === 'doc' ? o.name : o.path, onclick: function(e) { e.preventDefault(); open1(); }}),
            h('button', {type: 'button', class: 'jq-x', title: L('Quitar de la agrupación', 'Remove from group'), 'aria-label': L('Quitar de la agrupación', 'Remove from group'),
              onclick: function() { JQ.setMembers(kind, s.id, [i], false); }}, '×')
          ]);
          mem.addEventListener('contextmenu', function(e) {
            e.preventDefault();
            JQ.menuAt(e, [
              {label: kind === 'doc' ? L('Abrir documento', 'Open document') : L('Ver incidentes del código', 'Show the code’s incidents'), icon: 'fa-folder-open', action: open1},
              {sep: true},
              {label: L('Quitar de la agrupación', 'Remove from group'), icon: 'fa-times', action: function() { JQ.setMembers(kind, s.id, [i], false); }}
            ]);
          });
          box.appendChild(mem);
        });
      }
    });
  }

  function setMenu(kind, s) {
    var act_ids = kind === 'doc' ? JQ.activeDocIds() : JQ.activeTagIds();
    return [
      {label: L('Activar los miembros', 'Activate members'), icon: 'fa-check-square', action: function() {
        JQ.setAllActive(kind === 'doc' ? 'docs' : 'tags', true, members(kind, s).map(String)); }},
      {label: L('Añadir los elementos activados', 'Add activated items'), icon: 'fa-plus', disabled: !act_ids.length,
        action: function() { JQ.setMembers(kind, s.id, act_ids, true); }},
      {label: L('Memo de la agrupación…', 'Group memo…'), icon: 'fa-sticky-note', action: function() { if(JQ.openSetMemo) { JQ.openSetMemo(kind, s.id); } }},
      {sep: true},
      {label: L('Renombrar…', 'Rename…'), icon: 'fa-pen', action: function() { JQ.editSet(kind, s); }},
      {label: L('Eliminar agrupación', 'Delete group'), icon: 'fa-trash-alt', action: function() {
        JQ.confirm(L('Eliminar agrupación', 'Delete group'), L('Se eliminará la agrupación «', 'The set “') + s.name + L('» (no sus miembros).', '” will be deleted (not its members).'),
          L('Eliminar', 'Delete'), function() {
            return X.update(function(d) {
              var key = kind === 'doc' ? 'docsets' : 'tagsets';
              d[key] = d[key].filter(function(x) { return x.id !== s.id; });
              Object.keys(d.memoMeta).forEach(function(m) {
                var mm = d.memoMeta[m];
                if(mm.setId === s.id && (mm.kind === (kind === 'doc' ? 'docset' : 'tagset'))) { delete d.memoMeta[m]; }
              });
            }).then(function() { return true; }, JQ.err(L('No se pudo eliminar', 'Could not delete')));
          }, true);
      }}
    ];
  }

  JQ.editSet = function(kind, s) {
    var name = JQ.input('text', s ? s.name : '', {maxlength: 200, required: 'required'});
    var m = JQ.modal({
      title: s ? L('Renombrar agrupación', 'Rename group') : (kind === 'doc' ? L('Nueva muestra teórica', 'New theoretical sample') : L('Nueva familia de códigos', 'New code family')),
      body: JQ.field(L('Nombre', 'Name'), name),
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Guardar', 'Save'), primary: true, onClick: function() {
        var v = name.value.trim();
        if(!v) { name.focus(); return false; }
        return X.update(function(d) {
          var list = kind === 'doc' ? d.docsets : d.tagsets;
          if(s) { list.forEach(function(x) { if(x.id === s.id) { x.name = v; } }); }
          else {
            var n = {id: X.nextId(list), name: v};
            n[kind === 'doc' ? 'docs' : 'tags'] = [];

            var cur = kind === 'doc' ? JQ.activeDocIds() : JQ.activeTagIds();
            n[kind === 'doc' ? 'docs' : 'tags'] = cur;
            list.push(n);
          }
        }).then(function() { return true; }, JQ.err(L('No se pudo guardar', 'Could not save')));
      }}]
    });
    $(m.el).on('shown.bs.modal', function() { name.focus(); });
    name.addEventListener('keydown', function(e) { if(e.key === 'Enter') { e.preventDefault(); m.footer.lastChild.click(); } });
  };

  JQ.setMembers = function(kind, setId, ids, add) {
    return X.update(function(d) {
      (kind === 'doc' ? d.docsets : d.tagsets).forEach(function(s) {
        var list = members(kind, s);
        if(s.id !== setId) { return; }
        ids.forEach(function(i) {
          var p = list.indexOf(i);
          if(add && p === -1) { list.push(i); }
          if(!add && p !== -1) { list.splice(p, 1); }
        });
      });
    }).catch(JQ.err(L('No se pudo guardar', 'Could not save')));
  };

  function addDockButtons() {
    [['documents', 'docs', L('documentos', 'documents')], ['tags', 'tags', L('códigos', 'codes')]].forEach(function(c) {
      var actions = document.querySelector('#' + c[0] + ' .jq-dock-actions');
      if(!actions || actions.querySelector('.jq-act-all')) { return; }
      var b1 = h('button', {type: 'button', class: 'jq-dock-btn jq-act-all', title: L('Activar todos los ', 'Activate all ') + c[2], 'aria-label': L('Activar todos los ', 'Activate all ') + c[2],
        onclick: function() { JQ.setAllActive(c[1], true); }}, h('i', {class: 'far fa-check-square', 'aria-hidden': 'true'}));
      var b2 = h('button', {type: 'button', class: 'jq-dock-btn', title: L('Desactivar todos los ', 'Deactivate all ') + c[2], 'aria-label': L('Desactivar todos los ', 'Deactivate all ') + c[2],
        onclick: function() { JQ.setAllActive(c[1], false); }}, h('i', {class: 'far fa-square', 'aria-hidden': 'true'}));
      actions.insertBefore(b2, actions.firstChild);
      actions.insertBefore(b1, actions.firstChild);
    });
  }

  window.jqAfterRefresh = function(statusEl) {
    var list = statusEl.querySelector('.jq-stat-list');
    if(!list) { return; }
    var nd = JQ.activeDocIds().length, nt = JQ.activeTagIds().length;
    var segs = Object.keys(window.highlights || {}).length;
    list.appendChild(h('span', {class: 'jq-stat', title: L('Datos activados', 'Activated data')}, [h('i', {class: 'fas fa-check-square', 'aria-hidden': 'true'}), nd + ' ' + L('datos activados', 'data activated')]));
    list.appendChild(h('span', {class: 'jq-stat', title: L('Códigos activados', 'Activated codes')}, [h('i', {class: 'fas fa-tag', 'aria-hidden': 'true'}), nt + ' ' + L('códigos activados', 'codes activated')]));
    list.appendChild(h('span', {class: 'jq-stat', title: L('Incidentes codificados en el documento abierto', 'Coded incidents in the open document')}, [h('i', {class: 'fas fa-highlighter', 'aria-hidden': 'true'}), segs + ' ' + L('segmentos', 'incidents')]));
    list.appendChild(h('button', {type: 'button', class: 'jq-stat jq-stat-btn',
      title: L('Clic para cambiar entre O (cualquiera de los códigos) y Y (todos); Mayús+clic recupera', 'Click to switch between OR (any code) and AND (all codes); Shift+click retrieves'),
      onclick: function(e) {
        if(e.shiftKey) { JQ.retrieve(); return; }
        act.op = act.op === 'or' ? 'and' : 'or'; saveAct(); window.jqRefreshStatus();
      }}, [h('i', {class: 'fas fa-search', 'aria-hidden': 'true'}),
           L('Búsqueda sencilla de codificaciones (códigos combinados por \'', 'Simple coding search (codes combined by \'') + (act.op === 'and' ? L('Y', 'AND') : L('O', 'OR')) + '\')']));
  };

  $(function() {
    JQ.started = true;
    addDockButtons();
    applyView();
    renderRibbon();
    window.updateDocumentsList();
    window.updateTagsList();
    X.ready.then(function() { decorateLists(); });
    document.addEventListener('click', function(e) {
      if(e.target.closest('#load-all-tags, .jq-tag-name')) { docFilter = null; }
    }, true);
  });
})();
