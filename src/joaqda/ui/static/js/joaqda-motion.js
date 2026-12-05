(function() {
  'use strict';
  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function on() { return !(mq && mq.matches); }

  window.JQ = window.JQ || {};
  var M = JQ.motion = {};

  function play(el, cls) {
    if(!el || !on()) { return; }
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    el.addEventListener('animationend', function done(e) {
      if(e.target !== el) { return; }
      el.classList.remove(cls);
      el.removeEventListener('animationend', done);
    });
  }
  M.play = play;
  M.confirm = function(el) { play(el, 'jq-confirmed'); };

  var loading = false, loadTimer = 0;
  function settleLater(ms) {
    window.clearTimeout(loadTimer);
    loadTimer = window.setTimeout(function() { loading = false; }, ms);
  }
  if(typeof window.loadDocument === 'function') {
    var _load = window.loadDocument;
    window.loadDocument = function() {
      loading = true; settleLater(1500);
      return _load.apply(this, arguments);
    };
  }
  if(typeof window.setHighlight === 'function') {
    var _set = window.setHighlight;
    window.setHighlight = function(h) {
      var isNew = !(window.highlights && window.highlights['' + h.id]);
      if(loading) { settleLater(250); }
      _set.apply(this, arguments);
      if(!isNew || loading || !on()) { return; }
      var els = document.getElementsByClassName('highlight-' + h.id);
      var total = 0, i;
      for(i = 0; i < els.length; ++i) { total += els[i].textContent.length; }
      var delay = 0;

      for(i = 0; i < els.length; ++i) {
        var len = els[i].textContent.length;
        var dur = Math.max(140, Math.min(420, 120 + len * 4));
        els[i].style.setProperty('--dur', dur + 'ms');
        els[i].style.setProperty('--delay', delay + 'ms');
        delay += dur * 0.8;
        play(els[i], 'jq-ink');
      }
    };
  }

  var seen = new WeakMap();
  function watchPanel(el, cls) {
    if(!el) { return; }
    seen.set(el, el.classList.contains('jq-hidden'));
    new MutationObserver(function() {
      var was = seen.get(el), now = el.classList.contains('jq-hidden');
      seen.set(el, now);
      if(was && !now) { play(el, cls); }
    }).observe(el, {attributes: true, attributeFilter: ['class']});
  }
  ['documents', 'tags', 'jq-side'].forEach(function(id) { watchPanel(document.getElementById(id), 'jq-enter-x'); });
  watchPanel(document.querySelector('.jq-reader'), 'jq-enter-x');

  document.querySelectorAll('.jq-dock').forEach(function(dock) {
    var body = dock.querySelector('.jq-dock-body');
    if(!body) { return; }
    var collapsed = dock.classList.contains('jq-dock-collapsed');
    new MutationObserver(function() {
      var now = dock.classList.contains('jq-dock-collapsed');
      if(collapsed && !now) { play(body, 'jq-enter-y'); }
      collapsed = now;
    }).observe(dock, {attributes: true, attributeFilter: ['class']});
  });
})();
