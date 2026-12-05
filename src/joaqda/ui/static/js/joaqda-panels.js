/* JoaQDA · paneles de la izquierda
 * Filtro de códigos (Enter crea el código si no existe), filtro local de documentos, barra de frecuencia,
 * marca de «usado en este documento», botones al pasar el cursor, navegación con teclado y doble clic para maximizar un panel. */
(function() {
  'use strict';
  var JQ = window.JQ || {};
  var es = (document.documentElement.lang || 'es').slice(0, 2) === 'es';
  function L(a, b) { return es ? a : b; }
  var tagsList = document.getElementById('tags-list');
  var docsList = document.getElementById('documents-list');
  var tagsBody = document.getElementById('dock-body-tags');
  var search = document.getElementById('search-input');
  if(!tagsList || !tagsBody) { return; }

  function norm(s) { return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function(k) {
      if(k === 'text') { e.textContent = attrs[k]; } else if(k.indexOf('on') === 0) { e.addEventListener(k.slice(2), attrs[k]); } else if(attrs[k] !== null && attrs[k] !== undefined) { e.setAttribute(k, attrs[k]); }
    });
    (kids || []).forEach(function(c) { e.appendChild(c); });
    return e;
  }
  function icon(c) { return el('i', {class: 'fas ' + c, 'aria-hidden': 'true'}); }

  /* ───────── filtro de códigos ───────── */
  var fInput = el('input', {type: 'search', class: 'jq-filter-input', autocomplete: 'off', spellcheck: 'false',
    placeholder: L('Filtrar códigos · Enter crea uno nuevo', 'Filter codes · Enter creates a new one'), 'aria-label': L('Filtrar códigos', 'Filter codes')});
  var fWrap = el('div', {class: 'jq-filter', role: 'search'}, [icon('fa-search'), fInput]);
  tagsBody.insertBefore(fWrap, tagsList);
  var query = '';

  function rows() { return [].slice.call(tagsList.querySelectorAll('li.jq-tag-row, li.jq-vrow')); }
  function pathOf(li) { var a = li.querySelector('a.jq-tag-name'); return a ? (a.title || '') : ''; }
  function visibleLinks() {
    return rows().filter(function(li) { return !li.hidden; }).map(function(li) { return li.querySelector('a.jq-tag-name'); }).filter(Boolean);
  }
  function applyFilter() {
    var q = norm(query.trim());
    var all = rows();
    if(!q) { all.forEach(function(li) { li.hidden = false; }); return 0; }
    var hits = all.filter(function(li) { return norm(pathOf(li)).indexOf(q) !== -1; }).map(pathOf);
    var n = 0;
    all.forEach(function(li) {
      var p = pathOf(li), ok = hits.some(function(h) { return h === p || h.indexOf(p + '.') === 0 || p.indexOf(h + '.') === 0; });
      li.hidden = !ok;
      if(ok && norm(p).indexOf(q) !== -1) { n++; }
    });
    return n;
  }
  fInput.addEventListener('input', function() { query = fInput.value; applyFilter(); });
  fInput.addEventListener('keydown', function(e) {
    if(e.key === 'Escape') { fInput.value = ''; query = ''; applyFilter(); return; }
    if(e.key === 'ArrowDown') { var v = visibleLinks(); if(v[0]) { e.preventDefault(); v[0].focus(); } return; }
    if(e.key !== 'Enter') { return; }
    e.preventDefault();
    var name = fInput.value.trim();
    if(!name) { return; }
    var exact = Object.keys(window.tags).map(function(k) { return window.tags[k]; }).filter(function(t) { return norm(t.path) === norm(name); })[0];
    var sel = window.describeSelection && window.describeSelection();
    if(exact) {
      if(sel && JQ.codeSelection) { JQ.codeSelection([exact.id], null, exact.path); } else { var a = document.getElementById('tag-link-' + exact.id); if(a) { a.click(); } }
      return;
    }
    window.postJSON('/api/project/' + window.project_id + '/tag/new', {path: name, description: ''}).then(function(r) {
      if(window.addTag) { window.addTag({id: r.id, path: r.path || name, description: ''}); }
      fInput.value = ''; query = ''; applyFilter();
      if(JQ.toast) { JQ.toast(L('Código creado: ', 'Code created: ') + name); }
      if(sel && JQ.codeSelection) { JQ.codeSelection([r.id], null, name); }
    }).catch(function(err) { if(JQ.toast) { JQ.toast(String(err && err.message || err)); } });
  });

  /* ───────── decoración de cada fila ───────── */
  function decorate() {
    var max = 1;
    Object.keys(window.tags).forEach(function(k) { max = Math.max(max, window.tags[k].count || 0); });
    var used = {};
    Object.keys(window.highlights || {}).forEach(function(k) { (window.highlights[k].tags || []).forEach(function(t) { used[t] = true; }); });
    rows().forEach(function(li) {
      var id = li.getAttribute('data-tag-id');
      if(li.classList.contains('jq-tag-row')) {
        var t = window.tags[id];
        li.style.setProperty('--f', t ? Math.min(1, (t.count || 0) / max).toFixed(3) : 0);
        li.classList.toggle('is-used', !!used[id]);
        li.classList.toggle('is-zero', !t || !t.count);
        if(!li.querySelector('.jq-ra')) {
          var box = el('span', {class: 'jq-ra-box'}, [
            el('button', {type: 'button', class: 'jq-ra', title: L('Editar código', 'Edit code'), 'aria-label': L('Editar código', 'Edit code'), onclick: function(e) { e.stopPropagation(); window.editTag(+id); }}, [icon('fa-pen')]),
            el('button', {type: 'button', class: 'jq-ra', title: L('Más acciones', 'More actions'), 'aria-label': L('Más acciones', 'More actions'), 'data-jq-menu': '1', onclick: function(e) {
              e.stopPropagation();
              var r = e.currentTarget.getBoundingClientRect();
              li.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true, clientX: r.left, clientY: r.bottom, view: window}));
            }}, [icon('fa-ellipsis-h')])
          ]);
          li.insertBefore(box, li.querySelector('.badge'));
        }
      }
    });
    applyFilter();
  }
  var obs = new MutationObserver(function() { obs.disconnect(); decorate(); obs.observe(tagsList, {childList: true}); });
  decorate(); obs.observe(tagsList, {childList: true});

  /* ───────── teclado en el árbol ───────── */
  tagsList.addEventListener('keydown', function(e) {
    var a = e.target.closest && e.target.closest('a.jq-tag-name');
    if(!a) { return; }
    var li = a.closest('li'), vis = visibleLinks(), i = vis.indexOf(a);
    if(e.key === 'ArrowDown') { e.preventDefault(); if(vis[i + 1]) { vis[i + 1].focus(); } }
    else if(e.key === 'ArrowUp') { e.preventDefault(); if(i > 0) { vis[i - 1].focus(); } else { fInput.focus(); } }
    else if(e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      var tw = li.querySelector('.jq-twisty');
      if(tw && ((e.key === 'ArrowRight') === (tw.getAttribute('aria-expanded') === 'false'))) { e.preventDefault(); var p = pathOf(li); tw.click(); window.setTimeout(function() { var n = [].slice.call(tagsList.querySelectorAll('a.jq-tag-name')).filter(function(x) { return x.title === p; })[0]; if(n) { n.focus(); } }, 30); }
    }
    else if(e.key === 'F2' && li.getAttribute('data-tag-id')) { e.preventDefault(); window.editTag(+li.getAttribute('data-tag-id')); }
    else if(e.key === ' ') { var cb = li.querySelector('input.jq-act'); if(cb) { e.preventDefault(); cb.checked = !cb.checked; cb.dispatchEvent(new Event('change', {bubbles: true})); } }
  });

  /* ───────── filtro local de documentos (Enter sigue buscando en el texto) ───────── */
  if(search && docsList) {
    search.placeholder = L('Filtrar datos · Enter busca en el texto', 'Filter data · Enter searches the text');
    search.removeAttribute('minlength');
    function filterDocs() {
      var q = norm(search.value.trim());
      [].forEach.call(docsList.querySelectorAll('li.document-link'), function(li) { li.hidden = !!q && norm(li.textContent).indexOf(q) === -1; });
    }
    search.addEventListener('input', filterDocs);
    var dobs = new MutationObserver(function() { dobs.disconnect(); filterDocs(); dobs.observe(docsList, {childList: true}); });
    dobs.observe(docsList, {childList: true});
    var form = document.getElementById('search-form');
    if(form) { form.addEventListener('submit', function(e) { if(search.value.trim().length < 2) { e.preventDefault(); e.stopImmediatePropagation(); } }, true); }
  }

  /* ───────── doble clic en el título: maximizar un panel ───────── */
  var side = document.getElementById('jq-side');
  var saved = null;
  if(side) {
    side.addEventListener('dblclick', function(e) {
      var tg = e.target.closest && e.target.closest('[data-dock-toggle]');
      if(!tg) { return; }
      var name = tg.getAttribute('data-dock-toggle');
      var toggles = [].slice.call(side.querySelectorAll('[data-dock-toggle]'));
      function open(t) { return t.getAttribute('aria-expanded') === 'true'; }
      var onlyThis = toggles.every(function(t) { return (t.getAttribute('data-dock-toggle') === name) === open(t); });
      if(onlyThis && saved) {
        toggles.forEach(function(t) { if(!!saved[t.getAttribute('data-dock-toggle')] !== open(t)) { t.click(); } }); saved = null;
      } else {
        saved = {}; toggles.forEach(function(t) { saved[t.getAttribute('data-dock-toggle')] = open(t); });
        toggles.forEach(function(t) { var want = t.getAttribute('data-dock-toggle') === name; if(want !== open(t)) { t.click(); } });
      }
    });
  }
  /* ───────── nodos raíz (como «Documentos 456» / «Categorías y códigos 456») ───────── */
  var foldKey = 'jq-fold-' + window.project_id;
  var folded = (JQ.loadJSON ? JQ.loadJSON(foldKey, {}) : {});
  function makeRoot(list, key, label, iconCls, total) {
    var old = list.querySelector(':scope > li.jq-rootrow');
    if(old) { old.remove(); }
    var li = el('li', {class: 'list-group-item jq-rootrow', tabindex: '0', role: 'button', 'aria-expanded': folded[key] ? 'false' : 'true'}, [
      el('span', {class: 'jq-rootarrow', 'aria-hidden': 'true'}), icon(iconCls),
      el('span', {class: 'jq-rootname', text: label}), el('span', {class: 'jq-rootcount', text: String(total)})]);
    function toggle() {
      folded[key] = !folded[key]; list.classList.toggle('is-folded', !!folded[key]);
      li.setAttribute('aria-expanded', folded[key] ? 'false' : 'true');
      if(JQ.store) { JQ.store(foldKey, JSON.stringify(folded)); }
    }
    li.addEventListener('click', toggle);
    li.addEventListener('keydown', function(e) { if(e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    list.insertBefore(li, list.firstChild);
    list.classList.toggle('is-folded', !!folded[key]);
  }
  JQ.makeRoot = makeRoot; window.JQ = JQ;
  function roots() {
    var tt = 0; Object.keys(window.tags).forEach(function(k) { tt += window.tags[k].count || 0; });
    makeRoot(tagsList, 'tags', L('Categorías y códigos', 'Categories and codes'), 'fa-tags', tt);
    if(docsList) { makeRoot(docsList, 'docs', L('Fuentes de datos', 'Data sources'), 'fa-folder', Object.keys(window.documents).length); }
  }
  var robs = new MutationObserver(function() { robs.disconnect(); roots(); robs.observe(tagsList, {childList: true}); if(docsList) { robs.observe(docsList, {childList: true}); } });
  roots(); robs.observe(tagsList, {childList: true}); if(docsList) { robs.observe(docsList, {childList: true}); }

  /* ───────── escala de la interfaz: Ctrl+Alt + / − / 0 ───────── */
  var SCALE_KEY = 'jq-ui-scale', DEF = 66;
  function curScale() { var v = parseFloat(JQ.store ? JQ.store(SCALE_KEY) : null); return v >= 50 && v <= 110 ? v : DEF; }
  function setScale(v) {
    v = Math.max(50, Math.min(110, v)); document.documentElement.style.fontSize = v + '%';
    if(JQ.store) { JQ.store(SCALE_KEY, String(v)); }
    if(JQ.toast) { JQ.toast(L('Tamaño de la interfaz: ', 'Interface size: ') + Math.round(v / DEF * 100) + ' %'); }
  }
  document.documentElement.style.fontSize = curScale() + '%';
  document.addEventListener('keydown', function(e) {
    if(!(e.ctrlKey && e.altKey)) { return; }
    if(e.key === '+' || e.key === '=') { e.preventDefault(); setScale(curScale() + 4); }
    else if(e.key === '-' || e.key === '_') { e.preventDefault(); setScale(curScale() - 4); }
    else if(e.key === '0') { e.preventDefault(); setScale(DEF); }
  });
})();
