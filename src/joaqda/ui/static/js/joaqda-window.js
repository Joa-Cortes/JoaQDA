(function() {
  'use strict';
  var $ = window.jQuery;
  var ES = (document.documentElement.lang || 'es').toLowerCase().indexOf('es') === 0;

  var drag = null;
  document.addEventListener('pointerdown', function(e) {
    if(e.button !== 0 || e.target.closest('.close, button, a, input, select, textarea')) { return; }
    var head = e.target.closest('.modal-content > .modal-header');
    if(!head) { return; }
    var dlg = head.closest('.modal-dialog');
    if(!dlg) { return; }
    var r = dlg.getBoundingClientRect();
    drag = {
      dlg: dlg, head: head, x: e.clientX, y: e.clientY,
      dx: parseFloat(dlg.style.getPropertyValue('--dx')) || 0,
      dy: parseFloat(dlg.style.getPropertyValue('--dy')) || 0,
      rect: r
    };
    head.classList.add('is-dragging');
    try { head.setPointerCapture(e.pointerId); } catch(_) {}
    e.preventDefault();
  });
  document.addEventListener('pointermove', function(e) {
    if(!drag) { return; }
    var vw = window.innerWidth, vh = window.innerHeight, r = drag.rect;
    var mx = e.clientX - drag.x, my = e.clientY - drag.y;

    mx = Math.min(Math.max(mx, 80 - (r.left + r.width)), vw - 80 - r.left);
    my = Math.min(Math.max(my, -r.top), vh - 40 - r.top);
    drag.dlg.style.setProperty('--dx', (drag.dx + mx) + 'px');
    drag.dlg.style.setProperty('--dy', (drag.dy + my) + 'px');
  });
  function endDrag() {
    if(!drag) { return; }
    drag.head.classList.remove('is-dragging');
    drag = null;
  }
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);

  if($) {

    $(document).on('hidden.bs.modal', '.modal', function() {
      var d = this.querySelector('.modal-dialog');
      if(d) { d.style.removeProperty('--dx'); d.style.removeProperty('--dy'); }
      this.classList.remove('jq-behind');
      refreshBehind();
    });
    $(document).on('shown.bs.modal', '.modal', refreshBehind);
  }

  function refreshBehind() {
    var open = Array.prototype.slice.call(document.querySelectorAll('.modal.show'));
    open.forEach(function(m, i) { m.classList.toggle('jq-behind', i < open.length - 1); });
  }

  function initStart() {
    var win = document.querySelector('.jq-start-win[data-jq-start]');
    if(!win) { return; }
    var list = win.querySelector('.jq-rec-list');
    var field = win.querySelector('#jq-open-name');
    var openBtn = win.querySelector('#jq-open-btn');
    var nomatch = win.querySelector('.jq-nomatch');
    var counter = win.querySelector('.jq-count');
    var items = list ? Array.prototype.slice.call(list.querySelectorAll('.jq-rec')) : [];
    var selected = null;

    var rtf = (window.Intl && Intl.RelativeTimeFormat) ? new Intl.RelativeTimeFormat(ES ? 'es' : 'en', {numeric: 'auto'}) : null;
    items.forEach(function(a) {
      var iso = a.getAttribute('data-updated'), out = a.querySelector('.jq-rec-when');
      if(!iso || !out || !rtf) { return; }
      var diff = (new Date(iso).getTime() - Date.now()) / 1000, abs = Math.abs(diff);
      var units = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]];
      for(var i = 0; i < units.length; i++) {
        if(abs >= units[i][1]) { out.textContent = rtf.format(Math.round(diff / units[i][1]), units[i][0]); return; }
      }
      out.textContent = ES ? 'ahora' : 'now';
    });

    function visible() { return items.filter(function(a) { return !a.hidden; }); }
    function select(a, fill) {
      items.forEach(function(x) { x.classList.toggle('is-selected', x === a); x.setAttribute('aria-selected', x === a ? 'true' : 'false'); });
      selected = a;
      if(a && fill !== false) { field.value = a.getAttribute('data-name'); }
      if(openBtn) { openBtn.disabled = !a; }
      if(a) { a.scrollIntoView({block: 'nearest'}); }
    }
    function open(a) { if(a) { window.location.href = a.getAttribute('href'); } }

    items.forEach(function(a) {
      a.addEventListener('click', function(e) { e.preventDefault(); select(a); field.focus(); });
      a.addEventListener('dblclick', function(e) { e.preventDefault(); open(a); });
      a.addEventListener('keydown', function(e) {
        var v = visible(), i = v.indexOf(a);
        if(e.key === 'Enter') { e.preventDefault(); open(a); }
        else if(e.key === 'ArrowDown' && v[i + 1]) { e.preventDefault(); v[i + 1].focus(); select(v[i + 1]); }
        else if(e.key === 'ArrowUp' && v[i - 1]) { e.preventDefault(); v[i - 1].focus(); select(v[i - 1]); }
      });
    });

    if(field) {
      field.addEventListener('input', function() {
        var q = field.value.trim().toLowerCase(), shown = 0;
        items.forEach(function(a) {
          var hit = !q || a.getAttribute('data-name').toLowerCase().indexOf(q) !== -1;
          a.hidden = !hit; if(hit) { shown++; }
        });
        if(nomatch) { nomatch.style.display = (items.length && !shown) ? 'block' : 'none'; }
        if(counter) { counter.textContent = shown + (ES ? ' de ' : ' of ') + items.length; }
        var first = visible()[0];
        select(first || null, false);
      });
      field.addEventListener('keydown', function(e) {
        var v = visible(), i = v.indexOf(selected);
        if(e.key === 'Enter') { e.preventDefault(); open(selected || v[0]); }
        else if(e.key === 'ArrowDown') { e.preventDefault(); var n = v[Math.min(i + 1, v.length - 1)]; if(n) { select(n); } }
        else if(e.key === 'ArrowUp') { e.preventDefault(); var p = v[Math.max(i - 1, 0)]; if(p) { select(p); } }
      });
    }
    if(openBtn) { openBtn.addEventListener('click', function() { open(selected); }); }

    if(items.length) { select(items[0]); }
    if(field) { field.focus(); field.select(); }
  }

  if(document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', initStart); } else { initStart(); }
})();
