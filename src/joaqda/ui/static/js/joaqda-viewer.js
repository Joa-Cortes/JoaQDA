/* JoaQDA · encabezado del visor de documento
 * Título «Visor de documento: nombre (Página n/N)» y barra de iconos: primera/anterior/siguiente/última página,
 * zoom (−, +, 100 %), buscar, imprimir y exportar. «Página» = una altura de visor (los documentos no tienen páginas fijas). */
(function() {
  'use strict';
  var es = (document.documentElement.lang || 'es').slice(0, 2) === 'es';
  function L(a, b) { return es ? a : b; }
  var bar = document.getElementById('jq-viewer-tools');
  var scroller = document.getElementById('jq-reader-scroll');
  var titleEl = document.getElementById('jq-viewer-title');
  if(!bar || !scroller || !titleEl) { return; }
  var exportBtn = document.getElementById('export-button');

  function pageSize() { return Math.max(120, scroller.clientHeight - 24); }
  function pageCount() { return Math.max(1, Math.ceil((scroller.scrollHeight - 24) / pageSize())); }
  function pageNow() { return Math.min(pageCount(), Math.floor((scroller.scrollTop + 8) / pageSize()) + 1); }
  function goPage(n) {
    n = Math.max(1, Math.min(pageCount(), n));
    scroller.scrollTo({top: (n - 1) * pageSize(), behavior: 'smooth'});
  }

  function mk(id, icon, es_, en, fn) {
    var b = document.createElement('button');
    b.type = 'button'; b.id = id; b.className = 'jq-vb';
    b.title = L(es_, en); b.setAttribute('aria-label', L(es_, en));
    b.innerHTML = '<i class="fas ' + icon + '" aria-hidden="true"></i>';
    b.addEventListener('click', fn);
    return b;
  }
  function sep() { var s = document.createElement('span'); s.className = 'jq-vsep'; s.setAttribute('role', 'separator'); return s; }

  var pct = document.createElement('button');
  pct.type = 'button'; pct.id = 'jq-v-pct'; pct.className = 'jq-vb jq-vb-text';
  pct.title = L('Tamaño normal (Ctrl + 0)', 'Normal size (Ctrl + 0)');
  pct.addEventListener('click', function() { if(window.jqDocZoom) { window.jqDocZoom.reset(); } });
  function showPct(v) { pct.textContent = Math.round((v || (window.jqDocZoom ? window.jqDocZoom.get() : 1)) * 100) + ' %'; }
  document.addEventListener('jq:doczoom', function(e) { showPct(e.detail); window.setTimeout(update, 60); });

  var items = [
    mk('jq-v-first', 'fa-angle-double-up', 'Primera página', 'First page', function() { goPage(1); }),
    mk('jq-v-prev', 'fa-arrow-up', 'Página anterior', 'Previous page', function() { goPage(pageNow() - 1); }),
    mk('jq-v-next', 'fa-arrow-down', 'Página siguiente', 'Next page', function() { goPage(pageNow() + 1); }),
    mk('jq-v-last', 'fa-angle-double-down', 'Última página', 'Last page', function() { goPage(pageCount()); }),
    sep(),
    mk('jq-v-zout', 'fa-search-minus', 'Reducir el texto (Ctrl + rueda)', 'Smaller text (Ctrl + wheel)', function() { if(window.jqDocZoom) { window.jqDocZoom.change(-0.1); } }),
    mk('jq-v-zin', 'fa-search-plus', 'Ampliar el texto (Ctrl + rueda)', 'Larger text (Ctrl + wheel)', function() { if(window.jqDocZoom) { window.jqDocZoom.change(0.1); } }),
    pct,
    sep(),
    mk('jq-v-find', 'fa-search', 'Buscar en los documentos (Ctrl + K)', 'Search documents (Ctrl + K)', function() {
      var i = document.getElementById('search-input'); if(i) { if(window.jqOpenDock) { window.jqOpenDock('documents'); } i.focus(); i.select(); }
    }),
    mk('jq-v-print', 'fa-print', 'Imprimir el documento', 'Print document', printDoc),
    mk('jq-v-mode', 'fa-align-left', 'Ver solo el texto', 'Show text only', toggleMode)
  ];
  items.forEach(function(el) { bar.insertBefore(el, exportBtn); });
  showPct();

  /* Documentos con páginas (escaneos, PDF, fotos): alternar entre la página original y el texto solo. */
  var textMode = false;
  try { textMode = window.localStorage.getItem('jq-textmode') === '1'; } catch(e) {}
  function applyMode() {
    var c = document.getElementById('document-contents'), b = document.getElementById('jq-v-mode');
    if(!c || !b) { return; }
    c.classList.toggle('jq-textmode', textMode && c.classList.contains('has-pages'));
    var icon = b.querySelector('i'); icon.className = 'fas ' + (textMode ? 'fa-file-alt' : 'fa-align-left');
    b.title = L(textMode ? 'Ver la página original' : 'Ver solo el texto', textMode ? 'Show the original page' : 'Show text only');
    b.setAttribute('aria-label', b.title); b.classList.toggle('is-on', textMode);
    b.style.display = c.classList.contains('has-pages') ? '' : 'none';
    if(!textMode && window.JQ && window.JQ.pagesFit) { window.JQ.pagesFit(); }
  }
  function toggleMode() {
    textMode = !textMode;
    try { window.localStorage.setItem('jq-textmode', textMode ? '1' : '0'); } catch(e) {}
    applyMode();
  }

  function printDoc() {
    var c = document.getElementById('document-contents');
    if(!c || !c.textContent.trim()) { return; }
    var f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f);
    var d = f.contentWindow.document;
    d.open();
    d.write('<!doctype html><meta charset="utf-8"><title>' + (titleEl.textContent || '').replace(/</g, '&lt;') + '</title>' +
      '<style>body{font:12pt/1.6 Georgia,serif;margin:2cm;color:#000}mark,.highlight,[class*=hl]{background:#fff3b0}</style>' + c.innerHTML);
    d.close();
    f.contentWindow.focus();
    f.contentWindow.print();
    window.setTimeout(function() { f.remove(); }, 2000);
  }

  function update() {
    var has = window.current_document !== null && window.current_document !== undefined && window.documents && window.documents['' + window.current_document];
    var base = L('Visor de documento', 'Document viewer');
    if(has) {
      var n = pageCount(), p = pageNow();
      titleEl.textContent = base + ': ' + window.documents['' + window.current_document].name + '  (' + L('Página ', 'Page ') + p + '/' + n + ')';
    } else {
      titleEl.textContent = base;
    }
    var n2 = has ? pageCount() : 1, p2 = has ? pageNow() : 1;
    function dis(id, v) { var b = document.getElementById(id); if(b) { b.disabled = v; } }
    dis('jq-v-first', !has || p2 <= 1); dis('jq-v-prev', !has || p2 <= 1);
    dis('jq-v-next', !has || p2 >= n2); dis('jq-v-last', !has || p2 >= n2);
    dis('jq-v-print', !has);
    applyMode();
  }
  var q = null;
  function later() { if(q) { return; } q = window.requestAnimationFrame(function() { q = null; update(); }); }
  scroller.addEventListener('scroll', later, {passive: true});
  window.addEventListener('resize', later);
  var crumb = document.getElementById('jq-crumb');
  if(crumb) { new MutationObserver(function() { later(); window.setTimeout(later, 250); }).observe(crumb, {childList: true}); }
  var dc = document.getElementById('document-contents');
  if(dc) { new MutationObserver(later).observe(dc, {childList: true, subtree: true}); }
  update();
})();
