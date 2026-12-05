/* Deshacer / Rehacer (Ctrl+Z, Ctrl+Y / Ctrl+Mayús+Z) para la codificación.
 * Se registra lo que pasa por postJSON/deleteURL: resaltados (crear, cambiar, borrar) y códigos
 * (crear, renombrar/mover). Fusionar o borrar un código no se puede revertir: reinicia el historial. */
(function() {
  'use strict';
  var JQ = window.JQ = window.JQ || {}, L = function(a, b) { return JQ.L ? JQ.L(a, b) : a; };
  var origPost = window.postJSON, origDel = window.deleteURL;
  if(!origPost || !origDel) { return; }
  var undoSt = [], redoSt = [], busy = false, MAX = 100;
  var RE_HL_NEW = /^\/api\/project\/(\d+)\/document\/(\d+)\/highlight\/new$/;
  var RE_HL = /^\/api\/project\/(\d+)\/document\/(\d+)\/highlight\/(\d+)$/;
  var RE_TAG_NEW = /^\/api\/project\/(\d+)\/tag\/new$/;
  var RE_TAG = /^\/api\/project\/(\d+)\/tag\/(\d+)$/;
  var RE_TAG_MERGE = /^\/api\/project\/(\d+)\/tag\/merge$/;

  function changed() { try { if(JQ.refreshRibbon) { JQ.refreshRibbon(); } } catch(e) {} }
  var collecting = null;
  function push(rec) {
    if(collecting) { collecting.push(rec); return; }
    undoSt.push(rec); if(undoSt.length > MAX) { undoSt.shift(); }
    redoSt = []; changed();
  }
  function barrier() { undoSt = []; redoSt = []; changed(); }
  function clone(o) { return o ? JSON.parse(JSON.stringify(o)) : null; }
  function hlOf(id) { var hs = window.highlights; return hs ? clone(hs['' + id]) : null; }
  function hlBody(h) { return {start_offset: h.start_offset, end_offset: h.end_offset, tags: h.tags || []}; }
  function pid(m) { return '/api/project/' + m; }

  window.postJSON = function(url, data, args) {
    if(busy) { return origPost(url, data, args); }
    var m;
    if((m = RE_HL_NEW.exec(url))) {
      return origPost(url, data, args).then(function(r) {
        var rec = {id: r && r.id, label: L('Resaltado creado', 'Highlight created')};
        rec.undo = function() { return origDel(pid(m[1]) + '/document/' + m[2] + '/highlight/' + rec.id); };
        rec.redo = function() { return origPost(url, data).then(function(r2) { rec.id = r2.id; }); };
        if(rec.id) { push(rec); }
        return r;
      });
    }
    if((m = RE_HL.exec(url))) {
      var before = hlOf(m[3]);
      return origPost(url, data, args).then(function(r) {
        if(before) {
          push({label: L('Resaltado modificado', 'Highlight changed'),
                undo: function() { return origPost(url, hlBody(before)); },
                redo: function() { return origPost(url, data); }});
        }
        return r;
      });
    }
    if(RE_TAG_NEW.test(url)) {
      m = RE_TAG_NEW.exec(url);
      return origPost(url, data, args).then(function(r) {
        var rec = {id: r && r.id, label: L('Código creado', 'Code created')};
        rec.undo = function() { return origDel(pid(m[1]) + '/tag/' + rec.id); };
        rec.redo = function() { return origPost(url, data).then(function(r2) { rec.id = r2.id; }); };
        if(rec.id) { push(rec); }
        return r;
      });
    }
    if(RE_TAG_MERGE.test(url)) { return origPost(url, data, args).then(function(r) { barrier(); return r; }); }
    if((m = RE_TAG.exec(url))) {
      var t = window.tags && window.tags[m[2]];
      var prev = t ? {path: t.path, description: t.description} : null;
      return origPost(url, data, args).then(function(r) {
        if(prev && data) {
          var old = {};
          if('path' in data) { old.path = prev.path; }
          if('description' in data) { old.description = prev.description || ''; }
          push({label: L('Código cambiado', 'Code changed'),
                undo: function() { return origPost(url, old); },
                redo: function() { return origPost(url, data); }});
        }
        return r;
      });
    }
    return origPost(url, data, args);
  };

  window.deleteURL = function(url, args) {
    if(busy) { return origDel(url, args); }
    var m = RE_HL.exec(url);
    if(m) {
      var snap = hlOf(m[3]);
      return origDel(url, args).then(function(r) {
        if(snap) {
          var rec = {id: +m[3], label: L('Resaltado borrado', 'Highlight deleted')};
          rec.undo = function() { return origPost(pid(m[1]) + '/document/' + m[2] + '/highlight/new', hlBody(snap)).then(function(r2) { rec.id = r2.id; }); };
          rec.redo = function() { return origDel(pid(m[1]) + '/document/' + m[2] + '/highlight/' + rec.id); };
          push(rec);
        }
        return r;
      });
    }
    if(RE_TAG.test(url)) { return origDel(url, args).then(function(r) { barrier(); return r; }); }
    return origDel(url, args);
  };

  function run(from, to, verb, key) {
    if(busy) { return Promise.resolve(false); }
    var rec = from.pop();
    if(!rec) { JQ.toast && JQ.toast(L('No hay nada que ' + verb, 'Nothing to ' + (key === 'undo' ? 'undo' : 'redo'))); return Promise.resolve(false); }
    busy = true;
    return Promise.resolve().then(function() { return rec[key](); }).then(function() {
      to.push(rec); busy = false; changed();
      if(window.updateTagsList) { window.updateTagsList(); }
      if(JQ.toast) { JQ.toast((key === 'undo' ? L('Deshecho: ', 'Undone: ') : L('Rehecho: ', 'Redone: ')) + rec.label); }
      return true;
    }, function(err) {
      busy = false; from.length = 0; changed();
      if(JQ.toast) { JQ.toast(L('No se pudo ' + verb, 'Could not ' + (key === 'undo' ? 'undo' : 'redo')), String(err && err.message || err), true); }
      return false;
    });
  }
  /* varias operaciones seguidas cuentan como un solo paso (p. ej. mover un código con todos sus subcódigos) */
  function group(label, fn) {
    var outer = collecting, mine = collecting = [];
    return Promise.resolve().then(fn).then(function(r) {
      collecting = outer;
      if(mine.length) {
        push({label: label,
              undo: function() { return mine.slice().reverse().reduce(function(p, r) { return p.then(function() { return r.undo(); }); }, Promise.resolve()); },
              redo: function() { return mine.reduce(function(p, r) { return p.then(function() { return r.redo(); }); }, Promise.resolve()); }});
      }
      return r;
    }, function(e) { collecting = outer; mine.forEach(push); throw e; });
  }
  JQ.undo = {
    group: group,
    undo: function() { return run(undoSt, redoSt, 'deshacer', 'undo'); },
    redo: function() { return run(redoSt, undoSt, 'rehacer', 'redo'); },
    canUndo: function() { return undoSt.length > 0; },
    canRedo: function() { return redoSt.length > 0; },
    clear: barrier
  };

  document.addEventListener('keydown', function(e) {
    if(!(e.ctrlKey || e.metaKey) || e.altKey) { return; }
    var k = (e.key || '').toLowerCase();
    var isUndo = k === 'z' && !e.shiftKey, isRedo = k === 'y' || (k === 'z' && e.shiftKey);
    if(!isUndo && !isRedo) { return; }
    var t = e.target;
    if(t && (t.isContentEditable || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|range|color|file)$/i.test(t.type || 'text')))) { return; }   /* ahí manda el deshacer nativo */
    if(document.querySelector('.modal.show')) { return; }
    e.preventDefault();
    if(isUndo) { JQ.undo.undo(); } else { JQ.undo.redo(); }
  }, true);
})();
