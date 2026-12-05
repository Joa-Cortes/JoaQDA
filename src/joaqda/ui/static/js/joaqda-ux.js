(function() {
  'use strict';

  function t(s, a) { return window.gettext(s, a); }
  function $id(i) { return document.getElementById(i); }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }
  function store(k, v) {
    try {
      if(v === undefined) return window.localStorage.getItem(k);
      window.localStorage.setItem(k, v);
    } catch(e) {   }
    return null;
  }
  function loadJSON(key, fallback) {
    try { var v = JSON.parse(store(key) || 'null'); return v === null ? fallback : v; }
    catch(e) { return fallback; }
  }

  var themeBtn = $id('jq-theme');
  function setTheme(mode) {
    document.documentElement.setAttribute('data-theme', mode);
    store('jq-theme', mode);
    if(themeBtn) {
      themeBtn.setAttribute('aria-pressed', mode === 'dark' ? 'true' : 'false');
    }
  }
  if(themeBtn) {
    themeBtn.setAttribute('aria-pressed', document.documentElement.getAttribute('data-theme') === 'dark' ? 'true' : 'false');
    themeBtn.addEventListener('click', function() {
      setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    });
  }

  var toastBox = $id('jq-toasts');

  function explainError(detail) {
    var d = String(detail || '');
    if(/Status 401/.test(d)) return t("Your session expired. Reload the page and log in again.");
    if(/Status 403|Forbidden/i.test(d)) return t("You don't have permission to do this in this project.");
    if(/Status 404/.test(d)) return t("That item no longer exists. Someone may have deleted it.");
    if(/Status 5\d\d/.test(d)) return t("The server had a problem and nothing was saved. Try again in a moment.");
    if(/Failed to fetch|NetworkError|Load failed|redirect/i.test(d)) return t("No connection to the server. Check your network and try again.");
    return d;
  }

  function toast(title, opts) {
    opts = opts || {};
    if(!toastBox) { return; }
    var el = document.createElement('div');
    el.className = 'jq-toast' + (opts.error ? ' is-error' : '');
    el.setAttribute('role', opts.error ? 'alert' : 'status');
    var body = document.createElement('div');
    body.className = 'jq-toast-body';
    body.innerHTML = '<strong>' + esc(title) + '</strong>' + (opts.detail ? '<small>' + esc(opts.detail) + '</small>' : '');
    el.appendChild(body);
    function close() {
      if(!el.parentNode || el.classList.contains('is-leaving')) return;
      el.classList.add('is-leaving');
      window.setTimeout(function() { if(el.parentNode) el.parentNode.removeChild(el); }, 140);
    }
    if(opts.action) {
      var act = document.createElement('button');
      act.type = 'button';
      act.textContent = opts.action.label;
      act.addEventListener('click', function() { close(); opts.action.run(); });
      el.appendChild(act);
    }
    var x = document.createElement('button');
    x.type = 'button'; x.className = 'jq-x';
    x.setAttribute('aria-label', t("Close"));
    x.innerHTML = '&times;';
    x.addEventListener('click', close);
    el.appendChild(x);
    toastBox.appendChild(el);
    window.setTimeout(close, opts.error ? 20000 : (opts.action ? 9000 : 3500));
  }
  window.jqToast = toast;

  window.alert = function(message) {
    var parts = String(message).split('\n\n');
    var title = parts.shift();
    var detail = explainError(parts.join(' '));
    toast(title, {error: true, detail: detail});
  };

  var PALETTE = ['#345284', '#955545', '#6C4C02', '#097689', '#8A235E', '#049675', '#597417', '#916CB9'];
  var colorKey = 'jq-tagcolors-' + project_id;
  var colorOverrides = loadJSON(colorKey, {});

  var LEGACY_COLORS = {'#1d4ed7': '#345284', '#dc2625': '#955545', '#b45309': '#6C4C02', '#0f766e': '#097689', '#be185d': '#8A235E', '#15803d': '#049675', '#7c4a21': '#597417', '#475569': '#916CB9', '#eab308': '#6C4C02', '#16a34a': '#049675', '#2563eb': '#345284', '#db2777': '#8A235E', '#ea580c': '#955545'};
  Object.keys(colorOverrides).forEach(function(k) {
    var v = String(colorOverrides[k]).toLowerCase();
    if(LEGACY_COLORS[v]) colorOverrides[k] = LEGACY_COLORS[v];
  });

  function hashStr(s) {
    var h = 0;
    for(var i = 0; i < s.length; ++i) { h = (h * 31 + s.charCodeAt(i)) | 0; }
    return Math.abs(h);
  }
  function tagColor(tag) {
    if(!tag) return '#5B6270';
    if(colorOverrides[tag.id]) return colorOverrides[tag.id];
    return PALETTE[hashStr(tag.path.split('.')[0]) % PALETTE.length];
  }
  window.jqTagColor = tagColor;
  window.jqColorOverrides = colorOverrides;
  window.jqColorKey = colorKey;

  function colorHighlight(h) {
    var ts = (h.tags || []).map(function(i) { return tags['' + i]; }).filter(Boolean);
    ts.sort(function(a, b) { return a.path < b.path ? -1 : a.path > b.path ? 1 : 0; });
    var els = document.getElementsByClassName('highlight-' + h.id);
    for(var i = 0; i < els.length; ++i) {
      els[i].style.setProperty('--hl', ts.length ? tagColor(ts[0]) : '#9CA2AE');
      if(ts.length > 1) els[i].setAttribute('data-multi', ts.length);
      else els[i].removeAttribute('data-multi');
    }
  }

  var _setHighlight = window.setHighlight;
  window.setHighlight = function(h) {
    _setHighlight(h);
    colorHighlight(h);
    scheduleRefresh();
  };
  var _removeHighlight = window.removeHighlight;
  window.removeHighlight = function(id) {
    _removeHighlight(id);
    scheduleRefresh();
  };

  var tagModalBody = document.querySelector('#tag-add-modal .modal-body .container');
  var swatchWrap = document.createElement('div');
  swatchWrap.id = 'jq-swatch-wrap';
  swatchWrap.style.display = 'none';
  if(tagModalBody) {
    tagModalBody.insertBefore(swatchWrap, $id('tag-add-description'));
  }
  function renderSwatches(tag_id) {
    swatchWrap.innerHTML = '<span class="jq-swatch-label">' + esc(t("Colour")) + '</span>';
    var row = document.createElement('div');
    row.className = 'jq-swatches';
    var current = tagColor(tags['' + tag_id]);
    PALETTE.forEach(function(c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.style.background = c;
      b.setAttribute('aria-label', c);
      b.setAttribute('aria-pressed', c === current ? 'true' : 'false');
      b.addEventListener('click', function() {
        colorOverrides[tag_id] = c;
        store(colorKey, JSON.stringify(colorOverrides));
        renderSwatches(tag_id);
        updateTagsList();
      });
      row.appendChild(b);
    });
    swatchWrap.appendChild(row);
    swatchWrap.style.display = '';
  }
  var _editTag = window.editTag;
  window.editTag = function(tag_id) { _editTag(tag_id); renderSwatches(tag_id); };
  var _createTag = window.createTag;
  window.createTag = function() { _createTag(); swatchWrap.style.display = 'none'; };

  var collapseKey = 'jq-collapsed-' + project_id;
  var collapsed = loadJSON(collapseKey, {});

  window.updateTagsList = function() {
    var entries = Object.entries(tags);
    var asTree = sortTags[0] === 'path' && sortTags[1] === 'asc';
    sortByKey(entries, function(e) { return e[1][sortTags[0]]; }, sortTags[1] == 'desc');

    while(tags_list.firstChild) { tags_list.removeChild(tags_list.firstChild); }

    var byPath = {};
    entries.forEach(function(e) { byPath[e[1].path] = e[1]; });

    /* Padres virtuales: «Emoción» existe como carpeta aunque solo exista «Emoción.Miedo» */
    if(asTree) {
      var vs = {};
      entries.forEach(function(e) {
        var vp = e[1].path, vi;
        while((vi = vp.lastIndexOf('.')) > 0) {
          vp = vp.substr(0, vi);
          if(!byPath[vp] && !vs[vp]) { vs[vp] = {id: 'v:' + vp, path: vp, virtual: true, count: 0}; }
        }
      });
      Object.keys(vs).forEach(function(vp) { byPath[vp] = vs[vp]; entries.push([vs[vp].id, vs[vp]]); });
      entries.forEach(function(e) {
        if(e[1].virtual) { return; }
        var vp = e[1].path, vi;
        while((vi = vp.lastIndexOf('.')) > 0) { vp = vp.substr(0, vi); if(byPath[vp] && byPath[vp].virtual) { byPath[vp].count += (e[1].count || 0); } }
      });
      sortByKey(entries, function(e) { return e[1].path; }, false);
    }

    function ancestors(tag) {
      var out = [], p = tag.path, idx;
      while((idx = p.lastIndexOf('.')) > 0) {
        p = p.substr(0, idx);
        if(byPath[p]) out.unshift(byPath[p]);
      }
      return out;
    }

    entries.forEach(function(e) {
      var tag = e[1];
      var anc = asTree ? ancestors(tag) : [];
      if(anc.some(function(a) { return collapsed[a.id]; })) return;

      var nearest = anc.length ? anc[anc.length - 1] : null;
      var label = nearest ? tag.path.substr(nearest.path.length + 1) : tag.path;
      var hasChildren = asTree && entries.some(function(o) { return o[1].path.indexOf(tag.path + '.') === 0; });
      var isCurrent = current_tag !== null && current_tag !== '' &&
        (tag.path === current_tag || tag.path.indexOf(current_tag + '.') === 0);

      var li = document.createElement('li');
      li.className = 'list-group-item ' + (tag.virtual ? 'jq-vrow' : 'jq-tag-row') + (isCurrent ? ' tag-current' : '');
      li.style.setProperty('--depth', anc.length);
      li.style.setProperty('--hl', tag.virtual ? 'var(--stone)' : tagColor(tag));

      var lead;
      if(hasChildren) {
        lead = document.createElement('button');
        lead.type = 'button';
        lead.className = 'jq-twisty';
        lead.setAttribute('aria-expanded', collapsed[tag.id] ? 'false' : 'true');
        lead.setAttribute('aria-label', collapsed[tag.id] ? t("Expand") : t("Collapse"));
        lead.addEventListener('click', function() {
          collapsed[tag.id] = !collapsed[tag.id];
          store(collapseKey, JSON.stringify(collapsed));
          updateTagsList();
        });
      } else {
        lead = document.createElement('span');
        lead.className = 'jq-twisty-spacer';
      }
      li.appendChild(lead);

      var dot = document.createElement('span');
      dot.className = 'jq-dot';
      dot.setAttribute('aria-hidden', 'true');
      li.appendChild(dot);

      var a = document.createElement('a');
      a.id = 'tag-link-' + tag.id;
      a.className = 'jq-tag-name';
      a.title = tag.path;
      a.textContent = label;
      li.appendChild(a);

      var badge = document.createElement('span');
      badge.className = 'badge badge-secondary badge-pill';
      badge.id = 'tag-' + tag.id + '-count';
      badge.textContent = tag.count;
      li.appendChild(badge);

      if(!tag.virtual) { li.setAttribute('data-tag-id', '' + tag.id); }
      li.setAttribute('data-path', tag.path);
      a.tabIndex = 0;

      tags_list.appendChild(li);
      linkTag(a, tag.path);
    });

    if(entries.length === 0) {
      var empty = document.createElement('li');
      empty.className = 'list-group-item disabled';
      empty.textContent = t("There are no tags in this project yet.");
      tags_list.appendChild(empty);
    }

    updateModalTagsList();

    var hl_entries = Object.entries(highlights);
    for(var i = 0; i < hl_entries.length; ++i) { setHighlight(hl_entries[i][1]); }
    scheduleRefresh();
    refreshEmptyIfShown();
  };

  var pop = $id('hlinfo');
  var popSel = null, popItems = [], popActive = 0;
  var recentKey = 'jq-recent-' + project_id;
  var recent = loadJSON(recentKey, []);

  document.removeEventListener('selectionchange', window.selectionChanged);
  document.addEventListener('selectionchange', function() {
    current_selection = describeSelection();
  });

  pop.innerHTML =
    '<div class="jq-pop-head">' +
    '<input type="text" id="jq-pop-input" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="jq-pop-list" placeholder="' + esc(t("Type a code, press Enter")) + '" aria-label="' + esc(t("Code for the selected text")) + '">' +
    '<kbd>Esc</kbd></div>' +
    '<ul id="jq-pop-list" role="listbox"></ul>' +
    '<div class="jq-pop-foot"><span>' + esc(t("Keys 1–9 pick a code")) + '</span>' +
    '<button type="button" id="jq-pop-more">' + esc(t("More options…")) + '</button></div>';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', t("Code the selection"));

  var popInput = $id('jq-pop-input');
  var popList = $id('jq-pop-list');

  function candidates(q) {
    var all = Object.keys(tags).map(function(k) { return tags[k]; });
    q = q.trim().toLowerCase();
    all.forEach(function(tg) {
      var r = recent.indexOf(tg.id);
      tg._rank = r === -1 ? 1000 - tg.count : r;
    });
    all.sort(function(a, b) { return a._rank - b._rank || (a.path < b.path ? -1 : 1); });
    var hits = q ? all.filter(function(tg) { return tg.path.toLowerCase().indexOf(q) !== -1; }) : all;
    var items = hits.slice(0, 9).map(function(tg) { return {tag: tg}; });
    var exact = all.some(function(tg) { return tg.path.toLowerCase() === q; });
    if(q && !exact) items.push({create: popInput.value.trim()});
    return items;
  }

  function renderPop() {
    popItems = candidates(popInput.value);
    if(popActive >= popItems.length) popActive = Math.max(0, popItems.length - 1);
    popList.innerHTML = '';
    if(popItems.length === 0) {
      popList.innerHTML = '<li class="jq-pop-empty" role="presentation">' + esc(t("No codes yet. Type a name to create the first one.")) + '</li>';
    }
    popItems.forEach(function(it, i) {
      var li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', i === popActive ? 'true' : 'false');
      if(it.create) {
        li.innerHTML = '<span class="jq-num">+</span><span class="jq-name jq-create">' + esc(t("Create code “%(name)s”", {name: it.create})) + '</span>';
      } else {
        li.innerHTML = '<span class="jq-num">' + (i + 1) + '</span>' +
          '<span class="jq-dot" style="--hl:' + tagColor(it.tag) + '"></span>' +
          '<span class="jq-name" title="' + esc(it.tag.path) + '">' + esc(it.tag.path) + '</span>';
      }
      li.addEventListener('mousedown', function(e) { e.preventDefault(); });
      li.addEventListener('click', function() { choose(it); });
      popList.appendChild(li);
    });
  }

  function hidePop() { pop.style.display = 'none'; popSel = null; popInput.value = ''; }

  function showPop() {
    var sel = describeSelection();
    if(sel === null || current_document === null) { return; }
    var range = window.getSelection().getRangeAt(0);
    if(range.toString().match(onlyWhitespace)) { return; }
    var inside = document_contents.contains(range.commonAncestorContainer);
    if(!inside) { return; }
    popSel = sel;
    popActive = 0;
    popInput.value = '';
    renderPop();
    var rect = range.getBoundingClientRect();
    var sp = getScrollPos();
    pop.style.display = 'block';
    var w = pop.offsetWidth;
    var left = Math.min(Math.max(8, rect.left + sp.x), sp.x + document.documentElement.clientWidth - w - 8);
    pop.style.left = left + 'px';
    pop.style.top = (rect.bottom + sp.y + 8) + 'px';
  }

  function remember(id) {
    recent = [id].concat(recent.filter(function(x) { return x !== id; })).slice(0, 12);
    store(recentKey, JSON.stringify(recent));
  }

  function postHighlight(sel, tagIds) {
    return postJSON(
      '/api/project/' + project_id + '/document/' + current_document + '/highlight/new',
      {start_offset: sel[0], end_offset: sel[1], tags: tagIds}
    );
  }

  function applyTag(tagId, sel, name) {
    postHighlight(sel, [tagId]).then(function() {
      remember(tagId);
      var tg = tags['' + tagId];
      saved(t("Saved to “%(name)s”", {name: name || (tg ? tg.path : tagId)}));
    }).catch(function(error) {
      toast(t("Couldn't create highlight!"), {error: true, detail: explainError(error)});
    });
  }

  function choose(it) {
    if(!it || popSel === null) return;
    var sel = popSel;
    hidePop();
    window.getSelection().removeAllRanges();
    if(it.create) {
      postJSON('/api/project/' + project_id + '/tag/new', {path: it.create, description: ''})
      .then(function(reply) { last_added_tag = reply.id; applyTag(reply.id, sel, it.create); })
      .catch(function(error) {
        toast(t("Couldn't create tag!"), {error: true, detail: explainError(error)});
      });
    } else {
      applyTag(it.tag.id, sel, it.tag.path);
    }
  }

  popInput.addEventListener('input', function() { popActive = 0; renderPop(); });
  popInput.addEventListener('keyup', function(e) { e.stopPropagation(); });
  popInput.addEventListener('keydown', function(e) {
    if(e.key === 'ArrowDown') { e.preventDefault(); popActive = Math.min(popItems.length - 1, popActive + 1); renderPop(); }
    else if(e.key === 'ArrowUp') { e.preventDefault(); popActive = Math.max(0, popActive - 1); renderPop(); }
    else if(e.key === 'Enter') {
      e.preventDefault();
      if(e.shiftKey) { openMore(); } else { choose(popItems[popActive]); }
    }
    else if(e.key === 'Escape') { e.preventDefault(); hidePop(); }
    e.stopPropagation();
  });

  function openMore() {
    var sel = popSel;
    hidePop();
    if(sel) createHighlight(sel);
  }
  $id('jq-pop-more').addEventListener('click', openMore);

  /* La ventanilla de códigos ya no aparece sola al seleccionar texto: se codifica con clic derecho,
     clic en un código, o arrastrando (joaqda-quick.js). showPop queda sin uso a propósito. */
  function maybeShow() {}
  $id('document-view').addEventListener('mouseup', maybeShow);
  $id('document-view').addEventListener('keyup', function(e) {
    if(e.shiftKey || e.key === 'Shift') maybeShow();
  });
  document.addEventListener('mousedown', function(e) {
    if(pop.style.display !== 'none' && !pop.contains(e.target)) hidePop();
  });
  document.addEventListener('keydown', function(e) {
    if(pop.style.display === 'none' || popSel === null) return;
    var tgt = e.target;
    var typing = tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.isContentEditable);
    if(typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if(e.key === 'Escape') { hidePop(); return; }
    if(/^[1-9]$/.test(e.key)) {
      var it = popItems[parseInt(e.key, 10) - 1];
      if(it && !it.create) { e.preventDefault(); choose(it); }
    } else if(e.key.length === 1) {
      popInput.focus();
    }
  });

  var crumb = $id('jq-crumb');
  var statusEl = $id('jq-status');
  var lastMsg = '';
  var refreshQueued = false;

  var GT_ES = (document.documentElement.lang || 'es').slice(0, 2) === 'es';
  function G(es, en) { return GT_ES ? es : en; }
  function pluralHl(n) { return n === 1 ? G('1 incidente', '1 incident') : n + G(' incidentes', ' incidents'); }

  function refresh() {
    refreshQueued = false;
    if(crumb) {
      var parts = [project_name];
      if(current_document !== null && documents['' + current_document]) {
        parts.push(documents['' + current_document].name);
      } else if(current_tag !== null) {
        parts.push(current_tag === '' ? G("Todos los incidentes", "All incidents") : current_tag);
      } else if(typeof current_memo !== 'undefined' && current_memo !== null && memos && memos['' + current_memo]) {
        parts.push(memos['' + current_memo].title || t("Memos"));
      }
      crumb.innerHTML = parts.map(function(p) { return '<li>' + esc(p) + '</li>'; }).join('');
    }
    var nDocs = Object.keys(documents).length, nTags = Object.keys(tags).length;
    var nMemos = (typeof memos !== 'undefined' && memos) ? Object.keys(memos).length : 0;
    var cd = $id('dock-count-documents'), ct = $id('dock-count-tags'), cm = $id('dock-count-memos');
    if(cd) cd.textContent = nDocs;
    if(ct) ct.textContent = nTags;
    if(cm) cm.textContent = nMemos;
    if(statusEl) {
      var left = [];
      if(current_document !== null) {
        left.push('<span class="jq-stat jq-stat-here"><i class="fas fa-highlighter" aria-hidden="true"></i><span><b>' + esc(pluralHl(Object.keys(highlights).length)) + '</b> ' + esc(G("en este documento", "in this document")) + '</span></span>');
      }
      left.push('<span class="jq-stat"><i class="fas fa-file-alt" aria-hidden="true"></i>' + esc(nDocs + G(" datos", " data sources")) + '</span>');
      left.push('<span class="jq-stat"><i class="fas fa-tags" aria-hidden="true"></i>' + esc(nTags + G(" códigos", " codes")) + '</span>');
      left.push('<span class="jq-stat"><i class="fas fa-sticky-note" aria-hidden="true"></i>' + esc(nMemos + G(" memos", " memos")) + '</span>');
      statusEl.innerHTML = '<span class="jq-stat-list">' + left.join('') + '</span><span>' + esc(lastMsg) + '</span>';
      if(window.jqAfterRefresh) { window.jqAfterRefresh(statusEl); }
    }
  }
  function scheduleRefresh() {
    if(refreshQueued) return;
    refreshQueued = true;
    window.requestAnimationFrame(refresh);
  }
  function saved(msg) {
    var d = new Date();
    var hh = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    lastMsg = msg + ' · ' + hh;
    scheduleRefresh();
  }
  window.jqSaved = saved;
  window.jqRefreshStatus = function() { scheduleRefresh(); };

  var _hideSpinner = window.hideSpinner;
  window.hideSpinner = function() { _hideSpinner(); scheduleRefresh(); };
  var _updateDocumentsList = window.updateDocumentsList;
  window.updateDocumentsList = function() { _updateDocumentsList(); scheduleRefresh(); refreshEmptyIfShown(); };

  function emptyHTML() {
    var nd = Object.keys(documents).length, nt = Object.keys(tags).length;
    var title = nd ? t("Pick a document to start") : t("Start your analysis");
    var lead = nd ? t("Choose one from the list on the left. Select a passage and give it a code.")
                  : t("Three steps and you are coding.");
    function step(done, name, hint, btn) {
      return '<li class="' + (done ? 'done' : '') + '"><div><strong>' + esc(name) + '</strong><small>' + esc(hint) + '</small></div>' + btn + '</li>';
    }
    return '<div class="jq-empty-state jq-empty-live">' +
      '<h2>' + esc(title) + '</h2><p>' + esc(lead) + '</p><ol class="jq-steps">' +
      step(nd > 0, t("Import a document"), t("PDF, Word, text, HTML, EPUB and more."),
        '<button type="button" class="btn btn-sm btn-primary" onclick="createDocument()">' + esc(t("Add a document")) + '</button>') +
      step(nt > 1, t("Create your first code"), t("A code is a label for an idea, like “trust” or “fear”. Use dots to nest them: trust.neighbours."),
        '<button type="button" class="btn btn-sm btn-outline-primary" onclick="createTag()">' + esc(t("Create a tag")) + '</button>') +
      step(false, t("Select a passage"), t("Type the code's name and press Enter. Keys 1–9 pick from the list."), '') +
      '</ol></div>';
  }
  function renderEmpty() { document_contents.innerHTML = emptyHTML(); }
  function refreshEmptyIfShown() {
    if(document_contents && document_contents.querySelector('.jq-empty-live')) renderEmpty();
  }
  var _loadDocument = window.loadDocument;
  window.loadDocument = function(id) {
    _loadDocument(id);
    if(id === null) { current_document = null; renderEmpty(); }
    scheduleRefresh();
  };
  var _loadTag = window.loadTag;
  window.loadTag = function(path, page) { _loadTag(path, page); scheduleRefresh(); };
  if(document_contents.querySelector('.jq-empty')) { renderEmpty(); }

  var _buildBar = window.buildTagFilterBar;
  window.buildTagFilterBar = function() {
    var bar = _buildBar();
    if(!tagFilterActive()) return bar;
    function list(arr) { return arr.map(function(p) { return '<b>' + esc(p) + '</b>'; }).join(', '); }
    var bits = [];
    if(tag_filter.and.length) bits.push(esc(t("with")) + ' ' + list(tag_filter.and));
    if(tag_filter.or.length) bits.push(esc(t("at least one of")) + ' ' + list(tag_filter.or));
    if(tag_filter.not.length) bits.push('<span class="s-not">' + esc(t("without")) + ' ' + list(tag_filter.not) + '</span>');
    var p = document.createElement('p');
    p.className = 'tag-filter-sentence';
    p.innerHTML = esc(t("Highlights")) + ' ' + bits.join(' · ');
    bar.insertBefore(p, bar.firstChild);
    return bar;
  };

  window.jqOfferUndoHighlight = function(hl) {
    if(!hl) return;
    var doc_id = current_document;
    toast(t("Highlight deleted"), {
      action: {label: t("Undo"), run: function() {
        postJSON(
          '/api/project/' + project_id + '/document/' + doc_id + '/highlight/new',
          {start_offset: hl.start_offset, end_offset: hl.end_offset, tags: hl.tags}
        ).then(function() { saved(t("Highlight restored")); })
         .catch(function(error) { toast(t("Couldn't create highlight!"), {error: true, detail: explainError(error)}); });
      }}
    });
  };

  updateTagsList();
  scheduleRefresh();
})();

(function() {
  'use strict';
  var side = document.getElementById('jq-side');
  if(!side) return;
  var KEY = 'jq-layout-' + project_id;
  var layout = {};
  try { layout = JSON.parse(window.localStorage.getItem(KEY) || '{}') || {}; } catch(e) { layout = {}; }
  layout.collapsed = layout.collapsed || {};
  function save() { try { window.localStorage.setItem(KEY, JSON.stringify(layout)); } catch(e) {   } }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  var docs = document.getElementById('documents');
  var tagsDock = document.getElementById('tags');
  var memosDock = document.getElementById('memos');
  var splitH = document.getElementById('split-docs-tags');
  var splitM = document.getElementById('split-tags-memos');
  var splitV = document.getElementById('split-side-reader');
  var DOCKS = [docs, tagsDock, memosDock];
  var MIN_H = 64;

  function syncSplitH() {
    var c = function(d) { return d.classList.contains('jq-dock-collapsed'); };
    splitH.hidden = c(docs) || c(tagsDock);
    if(splitM) { splitM.hidden = c(tagsDock) || c(memosDock); }
  }
  function setCollapsed(name, collapsed, noSave) {
    var el = document.getElementById(name);
    if(!el) return;
    el.classList.toggle('jq-dock-collapsed', collapsed);
    var btn = el.querySelector('[data-dock-toggle]');
    if(btn) btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    layout.collapsed[name] = collapsed;
    syncSplitH();
    if(!noSave) save();
  }
  window.jqOpenDock = function(name) { setCollapsed(name, false); };

  Array.prototype.forEach.call(side.querySelectorAll('[data-dock-toggle]'), function(btn) {
    btn.addEventListener('click', function() {
      var name = btn.getAttribute('data-dock-toggle');
      setCollapsed(name, !document.getElementById(name).classList.contains('jq-dock-collapsed'));
    });
  });
  ['documents', 'tags', 'memos'].forEach(function(n) { setCollapsed(n, !!layout.collapsed[n], true); });

  /* Alturas de los paneles: se guardan como pesos (flex-grow). Arrastrar un divisor solo reparte entre sus dos vecinos. */
  function grows() { return DOCKS.map(function(d) { return d ? (parseFloat(getComputedStyle(d).flexGrow) || 1) : 1; }); }
  function applyGrows(g) { DOCKS.forEach(function(d, i) { if(d) { d.style.flex = g[i] + ' 1 0'; } }); }
  function moveBetween(i, st, dy) {
    var total = st.hs[i] + st.hs[i + 1];
    if(!(total > 0)) return;
    var h1 = clamp(st.hs[i] + dy, Math.min(MIN_H, total / 2), Math.max(total - MIN_H, total / 2));
    var pair = st.gs[i] + st.gs[i + 1];
    var g = st.gs.slice(); g[i] = pair * h1 / total; g[i + 1] = pair - g[i];
    applyGrows(g); layout.grows = g;
  }
  function setWidth(px) {
    px = clamp(px, 224, Math.round(window.innerWidth * 0.6));
    side.style.width = px + 'px';
    layout.width = px;
  }
  if(layout.grows && layout.grows.length === 3) applyGrows(layout.grows);
  if(layout.width) setWidth(layout.width);
  window.addEventListener('resize', function() { if(layout.width) setWidth(layout.width); });

  function drag(handle, onMove) {
    handle.addEventListener('pointerdown', function(e) {
      if(e.button !== 0) return;
      e.preventDefault();
      var start = {x: e.clientX, y: e.clientY, w: side.getBoundingClientRect().width,
                   hs: DOCKS.map(function(d) { return d ? d.getBoundingClientRect().height : 0; }), gs: grows()};
      handle.setPointerCapture(e.pointerId);
      handle.classList.add('is-dragging');
      document.body.style.userSelect = 'none';
      function move(ev) { onMove(ev, start); }
      function up() {
        handle.classList.remove('is-dragging');
        document.body.style.userSelect = '';
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        handle.removeEventListener('pointercancel', up);
        save();
      }
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
      handle.addEventListener('pointercancel', up);
    });
  }
  drag(splitV, function(ev, st) { setWidth(st.w + ev.clientX - st.x); });
  drag(splitH, function(ev, st) { moveBetween(0, st, ev.clientY - st.y); });
  if(splitM) { drag(splitM, function(ev, st) { moveBetween(1, st, ev.clientY - st.y); }); }

  function nudge(i, dy) {
    var st = {hs: DOCKS.map(function(d) { return d ? d.getBoundingClientRect().height : 0; }), gs: grows()};
    moveBetween(i, st, dy); save();
  }
  splitV.addEventListener('keydown', function(e) {
    var w = side.getBoundingClientRect().width;
    if(e.key === 'ArrowLeft') { setWidth(w - 16); save(); e.preventDefault(); }
    if(e.key === 'ArrowRight') { setWidth(w + 16); save(); e.preventDefault(); }
  });
  [[splitH, 0], [splitM, 1]].forEach(function(p) {
    if(!p[0]) return;
    p[0].addEventListener('keydown', function(e) {
      if(e.key === 'ArrowUp') { nudge(p[1], -24); e.preventDefault(); }
      if(e.key === 'ArrowDown') { nudge(p[1], 24); e.preventDefault(); }
    });
    p[0].addEventListener('dblclick', function() {
      DOCKS.forEach(function(d) { if(d) d.style.flex = ''; }); delete layout.grows; delete layout.ratio; save();
    });
  });
  splitV.addEventListener('dblclick', function() { side.style.width = ''; delete layout.width; save(); });
})();
