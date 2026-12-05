(function() {
  'use strict';
  var root = document.querySelector('[data-jh-home]');
  if(!root) { return; }
  var ES = (document.documentElement.lang || 'es').toLowerCase().indexOf('es') === 0;
  var list = document.getElementById('jh-home-list');
  var search = document.getElementById('jh-home-search');
  var sortBtn = document.getElementById('jh-home-sort');
  var sortList = document.getElementById('jh-sort-list');
  var sortValue = document.getElementById('jh-sort-value');
  var sortOpts = sortList ? Array.prototype.slice.call(sortList.querySelectorAll('[role="option"]')) : [];
  var sortMode = 'used';
  var counter = root.querySelector('[data-jh-count]');
  var nomatch = document.getElementById('jh-nomatch');
  var status = document.getElementById('jh-home-status');
  var items = list ? Array.prototype.slice.call(list.children) : [];

  /* Fecha relativa («hace 3 días») */
  var rtf = (window.Intl && Intl.RelativeTimeFormat) ? new Intl.RelativeTimeFormat(ES ? 'es' : 'en', {numeric: 'auto'}) : null;
  var units = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]];
  function ago(iso) {
    var t = new Date(iso).getTime();
    if(!rtf || isNaN(t)) { return ''; }
    var diff = (t - Date.now()) / 1000, abs = Math.abs(diff);
    for(var i = 0; i < units.length; i++) {
      if(abs >= units[i][1]) { return rtf.format(Math.round(diff / units[i][1]), units[i][0]); }
    }
    return ES ? 'ahora' : 'now';
  }
  items.forEach(function(li) {
    var out = li.querySelector('.jh-when');
    if(!out) { return; }
    var iso = li.getAttribute('data-updated');
    out.textContent = ago(iso);
    var d = new Date(iso);
    if(!isNaN(d)) { out.setAttribute('datetime', iso); out.title = d.toLocaleString(ES ? 'es' : 'en'); }
  });

  /* Búsqueda + orden */
  function apply() {
    if(!list) { return; }
    var q = (search.value || '').trim().toLowerCase(), shown = 0;
    var mode = sortMode;
    var sorted = items.slice().sort(function(a, b) {
      if(mode === 'name') { return a.getAttribute('data-name').localeCompare(b.getAttribute('data-name'), undefined, {sensitivity: 'base', numeric: true}); }
      var k = mode === 'created' ? 'data-created' : 'data-updated';
      return new Date(b.getAttribute(k)) - new Date(a.getAttribute(k));
    });
    sorted.forEach(function(li) {
      var hit = !q || li.getAttribute('data-name').toLowerCase().indexOf(q) !== -1;
      li.hidden = !hit; if(hit) { shown++; }
      list.appendChild(li);
    });
    if(nomatch) { nomatch.hidden = !(items.length && !shown); }
    if(status) { status.textContent = q ? (shown + (ES ? (shown === 1 ? ' proyecto coincide' : ' proyectos coinciden') : (shown === 1 ? ' project matches' : ' projects match'))) : ''; }
    if(counter) {
      var word = function(n) { return ES ? (n === 1 ? 'proyecto' : 'proyectos') : (n === 1 ? 'project' : 'projects'); };
      counter.textContent = q ? (shown + (ES ? ' de ' : ' of ') + items.length + ' ' + word(items.length)) : (items.length + ' ' + word(items.length));
    }
  }
  var timer = null;
  if(search) { search.addEventListener('input', function() { clearTimeout(timer); timer = setTimeout(apply, 120); }); search.addEventListener('keydown', function(e) {
    if(e.key === 'Enter') { var first = list && list.querySelector('li:not([hidden]) a'); if(first) { window.location.href = first.getAttribute('href'); } }
    else if(e.key === 'ArrowDown') { var f = list && list.querySelector('li:not([hidden]) a'); if(f) { e.preventDefault(); f.focus(); } }
  }); }
  /* Menú de orden propio: listbox accesible con teclado */
  if(sortBtn && sortList) {
    var activeIdx = 0;
    var setMode = function(v) {
      sortOpts.forEach(function(o, i) {
        var on = o.getAttribute('data-value') === v;
        o.setAttribute('aria-selected', on ? 'true' : 'false');
        if(on) { sortValue.textContent = o.textContent; activeIdx = i; }
      });
      sortMode = v;
    };
    var markActive = function(i) {
      activeIdx = Math.max(0, Math.min(sortOpts.length - 1, i));
      sortOpts.forEach(function(o, j) { o.classList.toggle('is-active', j === activeIdx); });
      sortList.setAttribute('aria-activedescendant', sortOpts[activeIdx].id);
    };
    var openMenu = function() {
      sortList.hidden = false; sortBtn.setAttribute('aria-expanded', 'true');
      var cur = sortOpts.findIndex(function(o) { return o.getAttribute('aria-selected') === 'true'; });
      markActive(cur < 0 ? 0 : cur); sortList.focus();
    };
    var closeMenu = function(back) {
      sortList.hidden = true; sortBtn.setAttribute('aria-expanded', 'false');
      sortList.removeAttribute('aria-activedescendant');
      if(back) { sortBtn.focus(); }
    };
    var choose = function(i) {
      var v = sortOpts[i].getAttribute('data-value');
      setMode(v);
      try { window.localStorage.setItem('jh-home-sort', v); } catch(e) {}
      closeMenu(true); apply();
    };
    try { var saved = window.localStorage.getItem('jh-home-sort'); if(saved && sortOpts.some(function(o) { return o.getAttribute('data-value') === saved; })) { setMode(saved); } } catch(e) {}
    sortBtn.addEventListener('click', function() { if(sortList.hidden) { openMenu(); } else { closeMenu(true); } });
    sortBtn.addEventListener('keydown', function(e) {
      if(e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openMenu(); }
    });
    sortList.addEventListener('keydown', function(e) {
      if(e.key === 'ArrowDown') { e.preventDefault(); markActive(activeIdx + 1); }
      else if(e.key === 'ArrowUp') { e.preventDefault(); markActive(activeIdx - 1); }
      else if(e.key === 'Home') { e.preventDefault(); markActive(0); }
      else if(e.key === 'End') { e.preventDefault(); markActive(sortOpts.length - 1); }
      else if(e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(activeIdx); }
      else if(e.key === 'Escape') { e.preventDefault(); closeMenu(true); }
      else if(e.key === 'Tab') { closeMenu(false); }
    });
    sortOpts.forEach(function(o, i) {
      o.addEventListener('mousemove', function() { markActive(i); });
      o.addEventListener('click', function() { choose(i); });
    });
    document.addEventListener('mousedown', function(e) { if(!sortList.hidden && !e.target.closest('[data-jh-sort]')) { closeMenu(false); } });
  }
  if(list) {
    list.addEventListener('keydown', function(e) {
      var a = e.target.closest('a.jh-row'); if(!a) { return; }
      var vis = Array.prototype.slice.call(list.querySelectorAll('li:not([hidden]) a.jh-row')), i = vis.indexOf(a);
      if(e.key === 'ArrowDown' && vis[i + 1]) { e.preventDefault(); vis[i + 1].focus(); }
      else if(e.key === 'ArrowUp') { e.preventDefault(); (vis[i - 1] || search).focus(); }
    });
    apply();
  }

  /* Tema claro/oscuro: la etiqueta no cambia; el estado lo comunica aria-pressed */
  var btn = document.getElementById('jh-home-theme');
  if(btn) {
    function paint() { btn.setAttribute('aria-pressed', document.documentElement.getAttribute('data-theme') === 'dark' ? 'true' : 'false'); }
    btn.addEventListener('click', function() {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { window.localStorage.setItem('jq-theme', next); } catch(e) {}
      paint();
    });
    paint();
  }
})();
