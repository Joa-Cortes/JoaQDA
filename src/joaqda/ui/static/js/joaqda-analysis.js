/* Análisis: reinicio, búsquedas, frecuencias, cobertura, comparación, resumen y acuerdo inter-codificación. */
(function() {
  'use strict';
  var JQ = window.JQ, L = JQ.L, h = JQ.h, X = JQ.X;

  /* ───────── funciones puras (probadas en tests/js) ───────── */
  function mergeLen(spans) {                    /* longitud de la unión de intervalos [a,b) */
    var s = spans.slice().sort(function(a, b) { return a[0] - b[0]; }), tot = 0, cur = null;
    s.forEach(function(x) { if(!cur || x[0] > cur[1]) { if(cur) { tot += cur[1] - cur[0]; } cur = [x[0], x[1]]; } else if(x[1] > cur[1]) { cur[1] = x[1]; } });
    if(cur) { tot += cur[1] - cur[0]; }
    return tot;
  }
  function kappa(a, b) {                        /* a, b: arrays de 0/1 del mismo largo */
    var n = a.length; if(!n) { return {n: 0, agree: 0, kappa: null}; }
    var both = 0, none = 0, ao = 0, bo = 0, i;
    for(i = 0; i < n; i++) { if(a[i] && b[i]) { both++; } else if(!a[i] && !b[i]) { none++; } if(a[i]) { ao++; } if(b[i]) { bo++; } }
    var po = (both + none) / n, pe = (ao / n) * (bo / n) + (1 - ao / n) * (1 - bo / n);
    return {n: n, agree: po, kappa: pe === 1 ? (po === 1 ? 1 : null) : (po - pe) / (1 - pe)};
  }
  function agreement(segments, coderA, coderB, tagIds, docs) {
    /* Por cada código, se compara carácter a carácter (por documento) lo codificado por A y por B. */
    var out = {};
    tagIds.forEach(function(t) {
      var a = [], b = [];
      docs.forEach(function(d) {
        var len = d.length, ia = new Uint8Array(len), ib = new Uint8Array(len);
        segments.forEach(function(s) {
          if(s.document_id !== d.id || s.tags.indexOf(t) < 0) { return; }
          var arr = s.author === coderA ? ia : s.author === coderB ? ib : null; if(!arr) { return; }
          for(var i = Math.max(0, s.start_offset); i < Math.min(len, s.end_offset); i++) { arr[i] = 1; }
        });
        for(var i = 0; i < len; i++) { a.push(ia[i]); b.push(ib[i]); }
      });
      out[t] = kappa(a, b);
    });
    return out;
  }
  JQ.analysisMath = {mergeLen: mergeLen, kappa: kappa, agreement: agreement};
  if(typeof module !== 'undefined') { module.exports = JQ.analysisMath; }

  /* ───────── datos del proyecto ───────── */
  var cache = null;
  function base() { return '/api/project/' + window.project_id; }
  function textLen(html) {
    var d = document.createElement('div'); d.innerHTML = html;
    return new TextEncoder().encode(d.textContent).length;
  }
  JQ.dataset = function(force) {
    if(cache && !force) { return cache; }
    var docs = Object.keys(window.documents).map(function(k) { return window.documents[k]; });
    cache = Promise.all(docs.map(function(d) {
      return Promise.all([getJSON(base() + '/document/' + d.id), getJSON(base() + '/document/' + d.id + '/contents')]).then(function(r) {
        var text = (r[1].contents || []).map(function(c) { return c.contents; }).join('');
        var plain = document.createElement('div'); plain.innerHTML = text;
        return {id: d.id, name: d.name, length: textLen(text), text: plain.textContent, hls: (r[0].highlights || []).map(function(x) {
          return {id: x.id, start: x.start_offset, end: x.end_offset, tags: x.tags}; })};
      });
    })).then(function(list) { return {docs: list}; });
    cache.catch(function() { cache = null; });
    return cache;
  };
  if(X && X.onChange) { X.onChange(function() {}); }
  ['highlight_add', 'highlight_delete', 'document_delete', 'tag_delete'].forEach(function(t) {
    document.addEventListener('jq-event-' + t, function() { cache = null; });
  });
  function stale() { cache = null; }
  var _post = window.postJSON;                 /* cualquier cambio invalida la copia local */
  window.postJSON = function() { stale(); return _post.apply(this, arguments); };
  var _del = window.deleteURL;
  window.deleteURL = function() { stale(); return _del.apply(this, arguments); };

  function tagList() { return Object.keys(window.tags).map(function(k) { return window.tags[k]; }).sort(function(a, b) { return a.path.localeCompare(b.path); }); }
  function busy(fn) {
    JQ.toast(L('Calculando…', 'Computing…'));
    return JQ.dataset().then(fn, JQ.err(L('No se pudieron leer los documentos', 'Could not read the documents')));
  }
  function pct(x) { return (Math.round(x * 1000) / 10) + '%'; }
  function table(head, rows, right) {
    return h('div', {class: 'jq-var-wrap'}, h('table', {class: 'table table-sm'}, [
      h('thead', {}, h('tr', {}, head.map(function(t, i) { return h('th', {class: right && right.indexOf(i) >= 0 ? 'text-right' : '', text: t}); }))),
      h('tbody', {}, rows.map(function(r) { return h('tr', {}, r.map(function(c, i) { return h('td', {class: right && right.indexOf(i) >= 0 ? 'text-right' : '', text: c}); })); }))]));
  }
  function withCSV(title, icon, body, csvName, csvRows, size) {
    JQ.modal({icon: icon, size: size || 'lg', title: title, body: body,
      buttons: [{label: L('Cerrar', 'Close')}, {label: L('Descargar CSV', 'Download CSV'), primary: true, onClick: function() { JQ.csv.download(csvName, JQ.csv.toCSV(csvRows)); return false; }}]});
  }

  /* ───────── reinicio ───────── */
  function resetActivation() {
    JQ.setAllActive('docs', false); JQ.setAllActive('tags', false);
    window.tag_filter = {and: [], or: [], not: []}; JQ.clearDocFilter();
    if(window.jqRefreshStatus) { window.jqRefreshStatus(); }
    JQ.toast(L('Activación reiniciada', 'Activation reset'), L('Sin documentos ni códigos activos', 'No active documents or codes'));
  }
  function resetParams() {
    JQ.act.op = 'or'; window.tag_filter = {and: [], or: [], not: []}; JQ.clearDocFilter();
    if(window.jqRefreshStatus) { window.jqRefreshStatus(); }
    JQ.toast(L('Parámetros de búsqueda reiniciados', 'Search parameters reset'));
  }

  /* ───────── búsquedas ───────── */
  function textSearch() {
    var q = JQ.input('search', '', {placeholder: L('Palabra o frase a buscar', 'Word or phrase to find')});
    var cs = h('input', {type: 'checkbox', id: 'jq-ts-case'});
    var out = h('div');
    function run() {
      var term = q.value.trim(); out.innerHTML = '';
      if(!term) { return; }
      busy(function(ds) {
        var re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), cs.checked ? 'g' : 'gi'), total = 0, ul = h('div');
        ds.docs.forEach(function(d) {
          var m, n = 0, snips = [];
          re.lastIndex = 0;
          while((m = re.exec(d.text))) {
            n++; if(snips.length < 5) { snips.push('…' + d.text.slice(Math.max(0, m.index - 40), m.index) + '«' + m[0] + '»' + d.text.slice(m.index + m[0].length, m.index + m[0].length + 40) + '…'); }
            if(m[0] === '') { re.lastIndex++; }
          }
          if(!n) { return; }
          total += n;
          ul.appendChild(h('div', {class: 'jq-hit'}, [
            h('a', {href: '#', text: d.name + ' (' + n + ')', onclick: function(e) { e.preventDefault(); window.loadDocument(d.id); $('.modal').modal('hide'); }}),
            h('ul', {}, snips.map(function(s) { return h('li', {text: s}); }))]));
        });
        out.appendChild(h('p', {class: 'jq-lead', text: total + L(' resultados', ' results')}));
        out.appendChild(ul);
      });
    }
    q.addEventListener('keydown', function(e) { if(e.key === 'Enter') { run(); } });
    JQ.modal({icon: 'fa-search', size: 'lg', title: L('Búsqueda de textos', 'Text search'), body: [JQ.field(L('Buscar', 'Search'), q),
      h('label', {class: 'jq-check', for: 'jq-ts-case'}, [cs, ' ', L('Distinguir mayúsculas', 'Match case')]), out],
      buttons: [{label: L('Cerrar', 'Close')}, {label: L('Buscar', 'Search'), primary: true, onClick: function() { run(); return false; }}]});
    setTimeout(function() { q.focus(); }, 300);
  }
  function complexSearch() {
    var rows = tagList(), sel = {};
    var list = h('div', {class: 'jq-var-wrap'});
    rows.forEach(function(t) {
      var s = JQ.select([['', '—'], ['and', L('Y (debe tenerlo)', 'AND (must have)')], ['or', L('O (alguno de)', 'OR (any of)')], ['not', L('NO (excluir)', 'NOT (exclude)')]], '');
      s.className = 'form-control form-control-sm'; sel[t.path] = s;
      list.appendChild(h('div', {class: 'jq-row2'}, [h('span', {text: t.path}), s]));
    });
    JQ.modal({icon: 'fa-sitemap', size: 'lg', title: L('Relaciones entre códigos (Y / O / NO)', 'Relations between codes (AND / OR / NOT)'),
      lead: L('Combina códigos: Y (todos), O (alguno), NO (excluir).', 'Combine codes: AND (all), OR (any), NOT (exclude).'), body: [list],
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Buscar', 'Search'), primary: true, onClick: function() {
        var f = {and: [], or: [], not: []};
        Object.keys(sel).forEach(function(p) { if(sel[p].value) { f[sel[p].value].push(p); } });
        if(!f.and.length && !f.or.length && !f.not.length) { JQ.toast(L('Elige al menos un código', 'Pick at least one code'), '', true); return false; }
        window.tag_filter = f;
        var docs = JQ.activeDocIds(); if(JQ.setDocFilter) { JQ.setDocFilter(docs); }
        window.history.pushState({tag_path: ''}, 'Highlights', window.base_path + '/project/' + window.project_id + '/highlights/');
        window.loadTag('');
      }}]});
  }

  /* ───────── frecuencias y cobertura ───────── */
  function stats(ds) {
    var by = {};
    tagList().forEach(function(t) { by[t.id] = {t: t, segs: 0, docs: {}, spans: {}}; });
    ds.docs.forEach(function(d) { d.hls.forEach(function(x) { x.tags.forEach(function(id) {
      var s = by[id]; if(!s) { return; } s.segs++; s.docs[d.id] = 1; (s.spans[d.id] = s.spans[d.id] || []).push([x.start, x.end]);
    }); }); });
    var total = ds.docs.reduce(function(a, d) { return a + d.length; }, 0);
    return Object.keys(by).map(function(k) { var s = by[k];
      var cov = Object.keys(s.spans).reduce(function(a, d) { return a + mergeLen(s.spans[d]); }, 0);
      return {path: s.t.path, segs: s.segs, docs: Object.keys(s.docs).length, cov: total ? cov / total : 0}; });
  }
  function frequencies() {
    busy(function(ds) {
      var rows = stats(ds).sort(function(a, b) { return b.segs - a.segs; });
      var max = rows.length ? rows[0].segs || 1 : 1;
      var body = [h('div', {class: 'jq-var-wrap'}, h('table', {class: 'table table-sm'}, [
        h('thead', {}, h('tr', {}, [L('Código', 'Code'), L('Incidentes', 'Incidents'), L('Documentos', 'Documents'), ''].map(function(t, i) { return h('th', {class: i && i < 3 ? 'text-right' : '', text: t}); }))),
        h('tbody', {}, rows.map(function(r) { return h('tr', {}, [h('td', {text: r.path}), h('td', {class: 'text-right', text: r.segs}), h('td', {class: 'text-right', text: r.docs}),
          h('td', {style: 'width:30%'}, h('div', {class: 'jq-bar'}, h('span', {style: 'width:' + Math.round(r.segs / max * 100) + '%'})))]); }))]))];
      withCSV(L('Frecuencias de códigos', 'Code frequencies'), 'fa-chart-bar', body, 'frecuencias-codigos.csv',
        [['codigo', 'segmentos', 'documentos']].concat(rows.map(function(r) { return [r.path, r.segs, r.docs]; })));
    });
  }
  function coverage() {
    busy(function(ds) {
      var rows = stats(ds).sort(function(a, b) { return b.cov - a.cov; });
      withCSV(L('Cobertura de códigos', 'Code coverage'), 'fa-percent',
        [JQ.note(L('Porcentaje del texto total que cada código cubre (sin contar solapamientos dos veces).', 'Share of the total text each code covers (overlaps counted once).')),
         table([L('Código', 'Code'), L('Cobertura', 'Coverage'), L('Incidentes', 'Incidents')], rows.map(function(r) { return [r.path, pct(r.cov), r.segs]; }), [1, 2])],
        'cobertura-codigos.csv', [['codigo', 'cobertura', 'segmentos']].concat(rows.map(function(r) { return [r.path, Math.round(r.cov * 10000) / 100, r.segs]; })));
    });
  }

  /* ───────── comparar casos/grupos y tabla de resumen ───────── */
  function groupings() {
    var g = [['doc', L('Cada documento', 'Each document')]];
    var p = JQ.variables.part('doc');
    p.defs.forEach(function(d) { g.push(['var:' + d.id, L('Atributo: ', 'Atributo: ') + d.name]); });
    return g;
  }
  function groupOf(key, d) {
    if(key === 'doc') { return d.name; }
    var v = JQ.variables.valueOf('doc', d.id, key.slice(4)); return v === '' ? L('(sin valor)', '(no value)') : v;
  }
  function compare() {
    var sel = JQ.select(groupings(), 'doc'), out = h('div'), last = [];
    function draw() {
      busy(function(ds) {
        var groups = [], seen = {};
        ds.docs.forEach(function(d) { var g = groupOf(sel.value, d); if(!seen[g]) { seen[g] = 1; groups.push(g); } });
        var cells = {}, tl = tagList();
        ds.docs.forEach(function(d) { var g = groupOf(sel.value, d); d.hls.forEach(function(x) { x.tags.forEach(function(id) { var k = id + '|' + g; cells[k] = (cells[k] || 0) + 1; }); }); });
        var head = [L('Código', 'Code')].concat(groups);
        last = [head].concat(tl.map(function(t) { return [t.path].concat(groups.map(function(g) { return cells[t.id + '|' + g] || 0; })); }));
        out.innerHTML = ''; out.appendChild(table(head, last.slice(1), groups.map(function(_, i) { return i + 1; })));
      });
    }
    sel.addEventListener('change', draw); draw();
    JQ.modal({icon: 'fa-columns', size: 'xl', title: L('Comparación constante', 'Constant comparison'),
      lead: L('Número de incidentes por código en cada documento o grupo (según un atributo).', 'Incidents per code in each document or group (by an attribute).'),
      body: [JQ.field(L('Comparar por', 'Compare by'), sel), out],
      buttons: [{label: L('Cerrar', 'Close')}, {label: L('Descargar CSV', 'Download CSV'), primary: true, onClick: function() { JQ.csv.download('comparacion.csv', JQ.csv.toCSV(last)); return false; }}]});
  }
  function summary() {
    busy(function(ds) {
      var defs = JQ.variables.part('doc').defs;
      var head = [L('Documento', 'Document'), L('Incidentes', 'Incidents'), L('Códigos', 'Codes'), L('Cobertura', 'Coverage')].concat(defs.map(function(d) { return d.name; }));
      var rows = ds.docs.map(function(d) {
        var codes = {}; d.hls.forEach(function(x) { x.tags.forEach(function(t) { codes[t] = 1; }); });
        var cov = d.length ? mergeLen(d.hls.map(function(x) { return [x.start, x.end]; })) / d.length : 0;
        return [d.name, d.hls.length, Object.keys(codes).length, pct(cov)].concat(defs.map(function(v) { return JQ.variables.valueOf('doc', d.id, v.id); }));
      });
      withCSV(L('Matriz de casos', 'Case matrix'), 'fa-table', [table(head, rows, [1, 2, 3])], 'resumen.csv', [head].concat(rows), 'xl');
    });
  }

  /* ───────── saturación teórica: códigos nuevos que aporta cada dato, en orden ───────── */
  function saturation() {
    busy(function(ds) {
      var seen = {}, acc = 0, rows = [];
      ds.docs.slice().sort(function(a, b) { return a.id - b.id; }).forEach(function(d) {
        var here = {}, fresh = 0;
        d.hls.forEach(function(x) { x.tags.forEach(function(t) { here[t] = 1; }); });
        Object.keys(here).forEach(function(t) { if(!seen[t]) { seen[t] = 1; fresh++; } });
        acc += fresh; rows.push([d.name, d.hls.length, Object.keys(here).length, fresh, acc]);
      });
      var last = rows.slice(-2).every(function(r) { return r[3] === 0; }) && rows.length > 2;
      withCSV(L('Saturación teórica', 'Theoretical saturation'), 'fa-chart-bar',
        [JQ.note(last ? L('Los últimos datos no aportaron códigos nuevos: señal de saturación.', 'The last data sources added no new codes: a sign of saturation.')
                      : L('Si los datos más recientes siguen aportando códigos nuevos, conviene seguir con el muestreo teórico.', 'If recent data keep adding new codes, continue theoretical sampling.')),
         table([L('Dato', 'Data source'), L('Incidentes', 'Incidents'), L('Códigos', 'Codes'), L('Códigos nuevos', 'New codes'), L('Acumulado', 'Cumulative')], rows, [1, 2, 3, 4])],
        'saturacion.csv', [['dato', 'incidentes', 'codigos', 'codigos_nuevos', 'acumulado']].concat(rows));
    });
  }

  /* ───────── acuerdo inter-codificación ───────── */
  function interCoder() {
    getJSON(base() + '/coders').then(function(r) {
      var coders = r.coders || [];
      if(coders.length < 2) {
        JQ.modal({icon: 'fa-user-friends', title: L('Acuerdo entre codificadores', 'Agreement between coders'),
          lead: L('Se necesitan al menos dos codificadores.', 'At least two coders are needed.'),
          body: [JQ.points([['fa-users', L('Invita a otra persona al proyecto desde Proyecto → Trabajo en equipo.', 'Invite someone from Project → Teamwork.')],
                            ['fa-highlighter', L('Cada una codifica los mismos documentos por su cuenta.', 'Each person codes the same documents independently.')],
                            ['fa-check-double', L('Aquí verás el acuerdo (kappa de Cohen) por código.', 'Here you will see the agreement (Cohen’s kappa) per code.')]])],
          buttons: [{label: L('Entendido', 'Got it'), primary: true}]});
        return;
      }
      var a = JQ.select(coders.map(function(c) { return [c, c]; }), coders[0]), b = JQ.select(coders.map(function(c) { return [c, c]; }), coders[1]), out = h('div'), last = [];
      function draw() {
        busy(function(ds) {
          if(a.value === b.value) { out.innerHTML = ''; out.appendChild(JQ.note(L('Elige dos codificadores distintos.', 'Pick two different coders.'))); return; }
          var tids = tagList().map(function(t) { return t.id; });
          var res = agreement(r.segments, a.value, b.value, tids, ds.docs);
          var rows = tagList().filter(function(t) { return res[t.id].n; }).map(function(t) { var k = res[t.id];
            return [t.path, pct(k.agree), k.kappa === null ? '—' : (Math.round(k.kappa * 100) / 100)]; });
          last = [['codigo', 'acuerdo', 'kappa']].concat(rows);
          out.innerHTML = ''; out.appendChild(table([L('Código', 'Code'), L('Acuerdo', 'Agreement'), 'Kappa'], rows, [1, 2]));
          out.appendChild(JQ.note(L('Kappa ≥ 0,8 indica acuerdo casi perfecto; 0,6–0,8 sustancial.', 'Kappa ≥ 0.8 is almost perfect agreement; 0.6–0.8 substantial.')));
        });
      }
      a.addEventListener('change', draw); b.addEventListener('change', draw); draw();
      JQ.modal({icon: 'fa-user-friends', size: 'lg', title: L('Acuerdo entre codificadores', 'Agreement between coders'),
        body: [h('div', {class: 'jq-row2'}, [JQ.field(L('Codificador A', 'Coder A'), a), JQ.field(L('Codificador B', 'Coder B'), b)]), out],
        buttons: [{label: L('Cerrar', 'Close')}, {label: L('Descargar CSV', 'Download CSV'), primary: true, onClick: function() { JQ.csv.download('acuerdo.csv', JQ.csv.toCSV(last)); return false; }}]});
    }, JQ.err(L('No se pudo leer a los codificadores', 'Could not read the coders')));
  }

  /* ───────── cinta: Crear/Buscar → Ver → Adicionales ───────── */
  var C = JQ.coding || {};
  JQ.defineTab('analysis', [
    {stack: true, items: [
      {id: 'an-reset-act', icon: 'fa-undo', es: 'Reiniciar activación', en: 'Reset activation', action: resetActivation},
      {id: 'an-reset-par', icon: 'fa-eraser', es: 'Reiniciar parámetros', en: 'Reset parameters', action: resetParams}]},
    {items: [{id: 'an-text', icon: 'fa-search', es: 'Búsqueda de textos', en: 'Text search', action: textSearch},
             {id: 'an-complex', icon: 'fa-sitemap', es: 'Relaciones entre códigos', en: 'Code relations', action: complexSearch}]},
    {items: [{id: 'an-freq', icon: 'fa-chart-bar', es: 'Frecuencias de códigos', en: 'Code frequencies', action: frequencies},
             {id: 'an-cov', icon: 'fa-percent', es: 'Cobertura de códigos', en: 'Code coverage', action: coverage}]},
    {items: [{id: 'an-compare', icon: 'fa-columns', es: 'Comparación constante', en: 'Constant comparison', action: compare},
             {id: 'an-sat', icon: 'fa-balance-scale', es: 'Saturación teórica', en: 'Theoretical saturation', action: saturation},
             {id: 'an-summary', icon: 'fa-table', es: 'Matriz de casos', en: 'Case matrix', action: summary}]},
    {stack: true, items: [
      {id: 'an-sub', icon: 'fa-sitemap', es: 'Estadística de subcategorías', en: 'Subcategory statistics', action: function() { if(C.subcodeStats) { C.subcodeStats(); } }},
      {id: 'an-cloud', icon: 'fa-cloud', es: 'Nube de categorías', en: 'Category cloud', action: function() { if(C.codeCloud) { C.codeCloud(); } }},
      {id: 'an-kappa', icon: 'fa-user-friends', es: 'Acuerdo entre codificadores', en: 'Agreement between coders', action: interCoder}]}
  ]);
})();
