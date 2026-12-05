/* Escaneos con OCR: la página original queda de fondo y el texto reconocido se coloca encima,
 * línea por línea. El texto es el del documento: se selecciona, se busca y se codifica igual. */
(function() {
  'use strict';
  var JQ = window.JQ = window.JQ || {};
  var host = null, ro = null, asked = {};

  function fit(page) {
    var w0 = parseFloat(page.getAttribute('data-w')), h0 = parseFloat(page.getAttribute('data-h'));
    var W = page.clientWidth;
    if(!w0 || !h0 || !W) { return; }
    var k = W / w0;
    [].forEach.call(page.querySelectorAll('.jq-ol'), function(sp) {
      var b = (sp.getAttribute('data-b') || '').split(' ').map(parseFloat);
      if(b.length !== 4 || b.some(isNaN)) { return; }
      sp.style.left = (b[0] * k) + 'px'; sp.style.top = (b[1] * k) + 'px';
      sp.style.height = (b[3] * k) + 'px'; sp.style.lineHeight = (b[3] * k) + 'px';
      sp.style.fontSize = Math.max(4, b[3] * k * .8) + 'px';
      sp.style.transform = 'none';
      var natural = sp.scrollWidth, target = b[2] * k;
      if(natural > 0 && target > 0) { sp.style.transform = 'scaleX(' + Math.min(3, target / natural) + ')'; }
    });
  }
  function setup(page) {
    var w0 = parseFloat(page.getAttribute('data-w')), h0 = parseFloat(page.getAttribute('data-h'));
    page.style.aspectRatio = w0 + ' / ' + h0;
    var n = +page.getAttribute('data-page'), img = page.querySelector('img');
    var docId = window.current_document;
    var urls = JQ.pageImages && JQ.pageImages(docId);
    if(img && urls && urls[n]) { img.src = urls[n]; }
    else if(!asked[docId] && JQ.reloadMedia) {            /* las imágenes aún no se han listado */
      asked[docId] = true;
      JQ.reloadMedia().then(function() { var u = JQ.pageImages(docId); if(u && img && u[n]) { img.src = u[n]; } });
    }
    page.setAttribute('data-laid', '1');
    if(ro) { ro.observe(page); }
    fit(page);
  }
  function scan() {
    if(!host) { return; }
    [].forEach.call(host.querySelectorAll('.jq-page:not([data-laid])'), setup);
    host.classList.toggle('has-pages', !!host.querySelector('.jq-page'));
  }
  function init() {
    host = document.getElementById('document-contents');
    if(!host) { return; }
    if(window.ResizeObserver) { ro = new ResizeObserver(function(es) { es.forEach(function(e) { fit(e.target); }); }); }
    new MutationObserver(function() { scan(); }).observe(host, {childList: true});
    document.addEventListener('jq:doczoom', function() { [].forEach.call(host.querySelectorAll('.jq-page'), fit); });
    scan();
  }
  JQ.pagesFit = function() { if(host) { [].forEach.call(host.querySelectorAll('.jq-page'), fit); } };
  if(document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init); } else { init(); }
})();
