(function() {
  'use strict';
  var wv = window.chrome && window.chrome.webview;
  var preview = /[?&]jqshell=preview\b/.test(window.location.search);
  var bar = document.getElementById('jq-appbar');
  if((!wv && !preview) || !bar) { return; }

  var titleEl = document.getElementById('jq-appbar-title');
  var maxBtn = bar.querySelector('[data-jq-win="maximize"]');
  var maximized = false;
  var ACTIONS = {minimize: 1, maximize: 1, restore: 1, close: 1};

  function post(msg) {
    if(wv) { wv.postMessage(msg); }
    else if(window.console) { console.info('[jq-shell preview] ->', msg); }
  }

  function syncTitle() {
    titleEl.textContent = (document.title || 'JoaQDA').replace(/\s*\|\s*JoaQDA$/, '') || 'JoaQDA';
  }
  function render() {
    bar.classList.toggle('is-maximized', maximized);
    if(maxBtn) {
      var label = maxBtn.getAttribute(maximized ? 'data-label-restore' : 'data-label-max');
      if(label) { maxBtn.setAttribute('aria-label', label); maxBtn.setAttribute('title', label); }
    }
  }

  bar.addEventListener('click', function(e) {
    var btn = e.target.closest('[data-jq-win]');
    if(!btn) { return; }
    var action = btn.getAttribute('data-jq-win');
    if(action === 'maximize' && maximized) { action = 'restore'; }
    if(!ACTIONS[action]) { return; }
    post({type: 'jq:window', action: action});
    if(preview && (action === 'maximize' || action === 'restore')) { maximized = !maximized; render(); }
  });

  if(wv) {
    wv.addEventListener('message', function(e) {
      var d = e.data;
      if(!d || d.type !== 'jq:state') { return; }
      maximized = d.maximized === true;
      bar.classList.toggle('is-inactive', d.active === false);
      render();
    });
  }

  syncTitle();
  var titleNode = document.querySelector('title');
  if(titleNode && window.MutationObserver) {
    new MutationObserver(syncTitle).observe(titleNode, {childList: true, characterData: true, subtree: true});
  }
  render();
  post({type: 'jq:ready'});
})();
