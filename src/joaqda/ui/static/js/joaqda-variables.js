/* Atributos de documento y de código: definición, editor tipo tabla, CSV, estadística y activación por valor. */
(function() {
  'use strict';
  var JQ = window.JQ, L = JQ.L, h = JQ.h, X = JQ.X;
  var TYPES = [['text', L('Texto', 'Text')], ['number', L('Número', 'Number')], ['date', L('Fecha', 'Date')], ['list', L('Lista', 'List')]];
  var tabLabel = document.getElementById('variables-tab'); if(tabLabel) { tabLabel.textContent = 'Atributos'; }
  var anaLabel = document.getElementById('analysis-tab'); if(anaLabel) { anaLabel.textContent = L('Análisis', 'Analysis'); }

  /* ───────── acceso a los datos ───────── */
  function part(scope) {
    var v = X.data && X.data.variables;
    if(!v) { return {defs: [], values: {}}; }
    return v[scope] || (v[scope] = {defs: [], values: {}});
  }
  function owners(scope) {
    if(scope === 'doc') {
      return Object.keys(window.documents).map(function(k) { return window.documents[k]; })
        .sort(function(a, b) { return a.name.localeCompare(b.name); })
        .map(function(d) { return {id: d.id, name: d.name}; });
    }
    return Object.keys(window.tags).map(function(k) { return window.tags[k]; })
      .sort(function(a, b) { return a.path.localeCompare(b.path); })
      .map(function(t) { return {id: t.id, name: t.path}; });
  }
  function valueOf(scope, ownerId, varId) {
    var row = part(scope).values['' + ownerId];
    return row && row['' + varId] !== undefined ? row['' + varId] : '';
  }
  function setValues(scope, changes) {          /* changes: [[ownerId, varId, value]] */
    return X.update(function(d) {
      var p = d.variables[scope];
      changes.forEach(function(c) {
        var row = p.values['' + c[0]] || (p.values['' + c[0]] = {});
        if(c[2] === '' || c[2] === null) { delete row['' + c[1]]; if(!Object.keys(row).length) { delete p.values['' + c[0]]; } }
        else { row['' + c[1]] = String(c[2]); }
      });
    });
  }
  function scopeName(scope, plural) {
    return scope === 'doc' ? (plural ? L('datos', 'data sources') : L('dato', 'data source')) : (plural ? L('códigos', 'codes') : L('código', 'code'));
  }
  JQ.variables = {part: part, owners: owners, valueOf: valueOf};

  /* ───────── lista de variables ───────── */
  function defForm(scope, def, done) {
    var name = JQ.input('text', def ? def.name : '', {placeholder: L('Nombre del atributo', 'Attribute name'), maxlength: '100'});
    var type = JQ.select(TYPES, def ? def.type : 'text');
    var opts = h('textarea', {class: 'form-control', rows: '3', placeholder: L('Una opción por línea', 'One option per line')});
    opts.value = def ? (def.options || []).join('\n') : '';
    var optsField = JQ.field(L('Opciones', 'Options'), opts);
    function sync() { optsField.style.display = type.value === 'list' ? '' : 'none'; }
    type.addEventListener('change', sync); sync();
    JQ.modal({
      icon: 'fa-list-alt', title: def ? L('Editar atributo', 'Edit attribute') : L('Nuevo atributo', 'New attribute'),
      body: [JQ.field(L('Nombre', 'Name'), name), JQ.field(L('Tipo', 'Type'), type), optsField],
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: 'OK', primary: true, onClick: function() {
        var nm = name.value.trim();
        if(!nm) { name.focus(); return false; }
        if(part(scope).defs.some(function(d) { return d.name.toLowerCase() === nm.toLowerCase() && (!def || d.id !== def.id); })) {
          JQ.toast(L('Ya existe un atributo con ese nombre', 'An attribute with that name already exists'), '', true); return false;
        }
        var options = type.value === 'list' ? opts.value.split('\n').map(function(x) { return x.trim(); }).filter(Boolean) : [];
        return X.update(function(d) {
          var p = d.variables[scope];
          if(def) { var t = p.defs.filter(function(x) { return x.id === def.id; })[0]; if(t) { t.name = nm; t.type = type.value; t.options = options; } }
          else { p.defs.push({id: X.nextId(p.defs), name: nm, type: type.value, options: options}); }
        }).then(function() { if(done) { done(); } }, JQ.err(L('No se pudo guardar', 'Could not save')));
      }}]
    });
  }
  function variableList(scope) {
    var box = h('div');
    function draw() {
      box.innerHTML = '';
      var p = part(scope);
      if(!p.defs.length) {
        box.appendChild(h('p', {class: 'jq-lead', text: L('Aún no hay atributos. Crea el primero con «Nuevo atributo».', 'No attributes yet. Create the first one with “New attribute”.')}));
        return;
      }
      var tb = h('tbody');
      p.defs.forEach(function(d) {
        var used = Object.keys(p.values).filter(function(k) { return p.values[k]['' + d.id] !== undefined; }).length;
        tb.appendChild(h('tr', {}, [
          h('td', {text: d.name}),
          h('td', {text: (TYPES.filter(function(t) { return t[0] === d.type; })[0] || ['', d.type])[1] + (d.type === 'list' && d.options.length ? ' (' + d.options.length + ')' : '')}),
          h('td', {class: 'text-right', text: used}),
          h('td', {class: 'text-right'}, [
            h('button', {type: 'button', class: 'btn btn-sm btn-outline-secondary', title: L('Editar', 'Edit'), 'aria-label': L('Editar', 'Edit'), onclick: function() { defForm(scope, d, draw); }}, [h('i', {class: 'fas fa-pen'})]),
            ' ',
            h('button', {type: 'button', class: 'btn btn-sm btn-outline-danger', title: L('Borrar', 'Delete'), 'aria-label': L('Borrar', 'Delete'), onclick: function() {
              JQ.confirm(L('Borrar atributo', 'Delete attribute'), L('Se borra «', 'This deletes “') + d.name + L('» y todos sus valores.', '” and all of its values.'), L('Borrar', 'Delete'), function() {
                return X.update(function(x) { var q = x.variables[scope]; q.defs = q.defs.filter(function(y) { return y.id !== d.id; });
                  Object.keys(q.values).forEach(function(k) { delete q.values[k]['' + d.id]; if(!Object.keys(q.values[k]).length) { delete q.values[k]; } }); }).then(function() { draw(); return true; });
              });
            }}, [h('i', {class: 'fas fa-trash'})])
          ])
        ]));
      });
      box.appendChild(h('table', {class: 'table table-sm'}, [
        h('thead', {}, h('tr', {}, [L('Atributo', 'Attribute'), L('Tipo', 'Type'), L('Con valor', 'With value'), '']
          .map(function(t, i) { return h('th', {class: i > 1 ? 'text-right' : '', text: t}); }))), tb]));
    }
    X.ready.then(draw);
    JQ.modal({
      icon: 'fa-list-alt', size: 'lg', title: L('Atributos de ', 'Attributes of ') + scopeName(scope, true),
      lead: scope === 'doc' ? L('Datos de cada documento: género, edad, fecha de entrevista…', 'Data about each document: gender, age, interview date…')
                            : L('Datos de cada código: tipo, prioridad, fuente…', 'Data about each code: type, priority, source…'),
      body: [box],
      buttons: [{label: L('Cerrar', 'Close')}, {label: L('Nuevo atributo', 'New attribute'), primary: true, onClick: function() { defForm(scope, null, draw); return false; }}]
    });
  }

  /* ───────── editor de datos ───────── */
  function autoColumns(scope) {
    if(scope === 'doc') {
      return [{key: 'segs', name: L('Nº de incidentes', 'Incidents')}, {key: 'codes', name: L('Nº de códigos', 'Codes')}];
    }
    return [{key: 'segs', name: L('Nº de incidentes', 'Incidents')}];
  }
  function dataEditor(scope) {
    var p = part(scope), rows = owners(scope), auto = autoColumns(scope), autoCells = {};
    var pending = [], timer = null;
    function flush() { var c = pending; pending = []; if(c.length) { setValues(scope, c).catch(JQ.err(L('No se pudo guardar', 'Could not save'))); } }
    function queue(c) { pending.push(c); clearTimeout(timer); timer = setTimeout(flush, 350); }
    if(!p.defs.length) {
      JQ.modal({icon: 'fa-table', title: L('Editor de datos', 'Data editor'), lead: L('Primero define algún atributo.', 'Define an attribute first.'),
        buttons: [{label: L('Cerrar', 'Close')}, {label: L('Crear atributo', 'Create attribute'), primary: true, onClick: function() { setTimeout(function() { defForm(scope, null, function() { dataEditor(scope); }); }, 300); }}], body: []});
      return;
    }
    var head = h('tr', {}, [h('th', {text: scope === 'doc' ? L('Documento', 'Document') : L('Código', 'Code')})]
      .concat(p.defs.map(function(d) { return h('th', {text: d.name, title: d.name}); }))
      .concat(auto.map(function(a) { return h('th', {class: 'jq-var-auto', text: a.name, title: L('Calculada automáticamente', 'Computed automatically')}); })));
    var tb = h('tbody');
    rows.forEach(function(r) {
      var tr = h('tr', {}, [h('th', {scope: 'row', text: r.name, title: r.name})]);
      p.defs.forEach(function(d) {
        var v = valueOf(scope, r.id, d.id), inp;
        if(d.type === 'list') { inp = JQ.select([['', '—']].concat(d.options.map(function(o) { return [o, o]; })), v);
          if(v && d.options.indexOf(v) < 0) { inp.appendChild(h('option', {value: v, text: v})); inp.value = v; } }
        else { inp = JQ.input(d.type === 'number' ? 'number' : d.type === 'date' ? 'date' : 'text', v, {step: 'any'}); }
        inp.className = 'form-control form-control-sm'; inp.setAttribute('aria-label', d.name + ' · ' + r.name);
        inp.addEventListener('change', function() { queue([r.id, d.id, inp.value]); });
        tr.appendChild(h('td', {}, [inp]));
      });
      auto.forEach(function(a) { var td = h('td', {class: 'jq-var-auto', text: '…'}); autoCells[r.id + ':' + a.key] = td; tr.appendChild(td); });
      tb.appendChild(tr);
    });
    var dlg = JQ.modal({
      icon: 'fa-table', size: 'xl', title: L('Editor de datos · ', 'Data editor · ') + scopeName(scope, true),
      lead: L('Escribe los valores; se guardan solos.', 'Type the values; they save automatically.'),
      body: [h('div', {class: 'jq-var-wrap'}, [h('table', {class: 'table table-sm jq-var-table'}, [h('thead', {}, head), tb])])],
      buttons: [{label: L('Cerrar', 'Close'), primary: true, onClick: function() { flush(); }}]
    });
    if(scope === 'doc' && JQ.dataset) {
      JQ.dataset().then(function(ds) {
        ds.docs.forEach(function(d) {
          var codes = {}; d.hls.forEach(function(x) { x.tags.forEach(function(t) { codes[t] = 1; }); });
          if(autoCells[d.id + ':segs']) { autoCells[d.id + ':segs'].textContent = d.hls.length; }
          if(autoCells[d.id + ':codes']) { autoCells[d.id + ':codes'].textContent = Object.keys(codes).length; }
        });
      }, function() {});
    } else {
      rows.forEach(function(r) { var c = window.tags['' + r.id]; if(autoCells[r.id + ':segs']) { autoCells[r.id + ':segs'].textContent = c ? c.count : 0; } });
    }
    return dlg;
  }

  /* ───────── CSV ───────── */
  function csvCell(v) { v = String(v === undefined || v === null ? '' : v); return /[",\n\r;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function toCSV(rows) { return rows.map(function(r) { return r.map(csvCell).join(','); }).join('\r\n'); }
  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    var first = text.split(/\r?\n/)[0] || '';
    var sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : (first.indexOf('\t') >= 0 && first.indexOf(',') < 0 ? '\t' : ',');
    var rows = [], row = [], cell = '', q = false, i = 0;
    for(; i < text.length; i++) {
      var c = text[i];
      if(q) { if(c === '"') { if(text[i + 1] === '"') { cell += '"'; i++; } else { q = false; } } else { cell += c; } }
      else if(c === '"') { q = true; }
      else if(c === sep) { row.push(cell); cell = ''; }
      else if(c === '\n' || c === '\r') { if(c === '\r' && text[i + 1] === '\n') { i++; } row.push(cell); rows.push(row); row = []; cell = ''; }
      else { cell += c; }
    }
    if(cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function(r) { return r.some(function(x) { return x !== ''; }); });
  }
  function download(name, text) {
    var a = h('a', {href: URL.createObjectURL(new Blob(['﻿' + text], {type: 'text/csv;charset=utf-8'})), download: name});
    document.body.appendChild(a); a.click(); a.remove();
  }
  JQ.csv = {toCSV: toCSV, parse: parseCSV, download: download};
  function exportCSV(scope) {
    var p = part(scope);
    var head = [scope === 'doc' ? 'documento' : 'codigo'].concat(p.defs.map(function(d) { return d.name; }));
    var rows = owners(scope).map(function(o) { return [o.name].concat(p.defs.map(function(d) { return valueOf(scope, o.id, d.id); })); });
    download('variables-' + (scope === 'doc' ? 'documentos' : 'codigos') + '.csv', toCSV([head].concat(rows)));
  }
  function importCSV(scope) {
    var file = h('input', {type: 'file', accept: '.csv,.tsv,.txt'});
    var status = h('div', {class: 'jq-note', text: L('La primera columna identifica el ', 'The first column identifies the ') + scopeName(scope) + L('; las demás son atributos.', '; the others are attributes.')});
    JQ.modal({
      icon: 'fa-file-import', title: L('Importar atributos de ', 'Import attributes of ') + scopeName(scope, true),
      lead: L('Un archivo CSV con una fila por ', 'A CSV file with one row per ') + scopeName(scope) + '.',
      body: [JQ.fileDrop(file, L('Elegir archivo CSV (o arrástralo aquí)', 'Choose a CSV file (or drop it here)')), status],
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Importar', 'Import'), primary: true, onClick: function() {
        if(!file.files[0]) { return false; }
        return new Promise(function(resolve) {
          var fr = new FileReader();
          fr.onload = function() { resolve(applyCSV(scope, parseCSV(String(fr.result)))); };
          fr.readAsText(file.files[0], 'utf-8');
        });
      }}]
    });
  }
  function applyCSV(scope, rows) {
    if(rows.length < 2) { JQ.toast(L('El archivo no tiene datos', 'The file has no data'), '', true); return false; }
    var head = rows[0].slice(1).map(function(x) { return x.trim(); });
    var byName = {}; owners(scope).forEach(function(o) { byName[o.name.toLowerCase()] = o.id; });
    var missing = 0, changes = [], newDefs = [];
    var existing = {}; part(scope).defs.forEach(function(d) { existing[d.name.toLowerCase()] = d; });
    head.forEach(function(n, i) {
      if(!n || existing[n.toLowerCase()]) { return; }
      var numeric = rows.slice(1).every(function(r) { return !r[i + 1] || !isNaN(parseFloat(String(r[i + 1]).replace(',', '.'))) && isFinite(String(r[i + 1]).replace(',', '.')); });
      newDefs.push({name: n, type: numeric ? 'number' : 'text'});
    });
    return X.update(function(d) {
      var p = d.variables[scope];
      newDefs.forEach(function(nd) { p.defs.push({id: X.nextId(p.defs), name: nd.name, type: nd.type, options: []}); });
      var ids = {}; p.defs.forEach(function(x) { ids[x.name.toLowerCase()] = x; });
      rows.slice(1).forEach(function(r) {
        var id = byName[String(r[0]).trim().toLowerCase()];
        if(id === undefined) { missing++; return; }
        head.forEach(function(n, i) {
          var def = ids[n.toLowerCase()], v = (r[i + 1] || '').trim(); if(!def || v === '') { return; }
          if(def.type === 'number') { v = v.replace(',', '.'); }
          if(def.type === 'list' && def.options.indexOf(v) < 0) { def.options.push(v); }
          var row = p.values['' + id] || (p.values['' + id] = {}); row['' + def.id] = v;
        });
      });
    }).then(function() {
      JQ.toast(L('Atributos importados', 'Attributes imported'), missing ? missing + L(' filas sin coincidencia', ' rows without a match') : '');
      return true;
    }, function(e) { JQ.err(L('No se pudo importar', 'Could not import'))(e); return false; });
  }

  /* ───────── estadística ───────── */
  function variableStats(scope) {
    var p = part(scope), os = owners(scope);
    if(!p.defs.length) { JQ.toast(L('Primero define algún atributo', 'Define an attribute first'), '', true); return; }
    var sel = JQ.select(p.defs.map(function(d) { return [String(d.id), d.name]; }), String(p.defs[0].id));
    var out = h('div');
    function draw() {
      out.innerHTML = '';
      var d = p.defs.filter(function(x) { return '' + x.id === sel.value; })[0];
      var vals = os.map(function(o) { return valueOf(scope, o.id, d.id); });
      var filled = vals.filter(function(v) { return v !== ''; });
      out.appendChild(h('p', {class: 'jq-lead', text: filled.length + L(' de ', ' of ') + os.length + ' ' + scopeName(scope, true) + L(' con valor', ' with a value')}));
      if(d.type === 'number') {
        var nums = filled.map(parseFloat).filter(function(x) { return !isNaN(x); }).sort(function(a, b) { return a - b; });
        if(nums.length) {
          var sum = nums.reduce(function(a, b) { return a + b; }, 0), mid = nums.length >> 1;
          var med = nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
          out.appendChild(JQ.points([['fa-arrow-down', L('Mínimo: ', 'Min: ') + nums[0]], ['fa-arrow-up', L('Máximo: ', 'Max: ') + nums[nums.length - 1]],
            ['fa-equals', L('Media: ', 'Mean: ') + (Math.round(sum / nums.length * 100) / 100)], ['fa-grip-lines', L('Mediana: ', 'Median: ') + med]]));
        }
        return;
      }
      var counts = {}; filled.forEach(function(v) { counts[v] = (counts[v] || 0) + 1; });
      var keys = Object.keys(counts).sort(function(a, b) { return counts[b] - counts[a]; });
      var max = keys.length ? counts[keys[0]] : 1, tb = h('tbody');
      keys.forEach(function(k) { tb.appendChild(h('tr', {}, [h('td', {text: k}), h('td', {class: 'text-right', text: counts[k]}),
        h('td', {style: 'width:40%'}, h('div', {class: 'jq-bar'}, h('span', {style: 'width:' + Math.round(counts[k] / max * 100) + '%'})))])); });
      if(!keys.length) { return; }
      out.appendChild(h('table', {class: 'table table-sm'}, [h('thead', {}, h('tr', {}, [h('th', {text: L('Valor', 'Value')}), h('th', {class: 'text-right', text: 'n'}), h('th')])), tb]));
    }
    sel.addEventListener('change', draw); draw();
    JQ.modal({icon: 'fa-chart-bar', size: 'lg', title: L('Estadística de atributos de ', 'Statistics of ') + scopeName(scope, true), body: [JQ.field(L('Atributo', 'Attribute'), sel), out],
      buttons: [{label: L('Cerrar', 'Close'), primary: true}]});
  }

  /* ───────── activar documentos por valor ───────── */
  function matches(def, v, op, target) {
    if(v === '') { return op === 'empty'; }
    if(op === 'empty') { return false; }
    if(def.type === 'number') {
      var a = parseFloat(v), b = parseFloat(target);
      if(op === 'gt') { return a > b; } if(op === 'lt') { return a < b; } if(op === 'ne') { return a !== b; } return a === b;
    }
    if(def.type === 'date') {
      if(op === 'gt') { return v > target; } if(op === 'lt') { return v < target; } if(op === 'ne') { return v !== target; } return v === target;
    }
    var lv = v.toLowerCase(), lt = String(target).toLowerCase();
    if(op === 'has') { return lv.indexOf(lt) >= 0; } if(op === 'ne') { return lv !== lt; } return lv === lt;
  }
  JQ.variables.matches = matches;
  function activateByValue() {
    var p = part('doc');
    if(!p.defs.length) { JQ.toast(L('Primero define algún atributo de los datos', 'Define a data attribute first'), '', true); return; }
    var sel = JQ.select(p.defs.map(function(d) { return [String(d.id), d.name]; }), String(p.defs[0].id));
    var op = JQ.select([], 'eq'), valBox = h('div'), val = null;
    var count = h('p', {class: 'jq-note'});
    function def() { return p.defs.filter(function(x) { return '' + x.id === sel.value; })[0]; }
    function ops() {
      var d = def(), o = [['eq', L('es igual a', 'equals')], ['ne', L('es distinto de', 'is not')]];
      if(d.type === 'number' || d.type === 'date') { o.push(['gt', L('es mayor que', 'is greater than')], ['lt', L('es menor que', 'is less than')]); }
      if(d.type === 'text') { o.push(['has', L('contiene', 'contains')]); }
      o.push(['empty', L('está vacío', 'is empty')]);
      op.innerHTML = ''; o.forEach(function(x) { op.appendChild(h('option', {value: x[0], text: x[1]})); });
      valBox.innerHTML = '';
      if(d.type === 'list') { val = JQ.select(d.options.map(function(x) { return [x, x]; }), d.options[0] || ''); }
      else { val = JQ.input(d.type === 'number' ? 'number' : d.type === 'date' ? 'date' : 'text', '', {step: 'any'}); }
      val.addEventListener('input', preview); val.addEventListener('change', preview);
      valBox.appendChild(val); preview();
    }
    function found() {
      var d = def();
      return owners('doc').filter(function(o) { return matches(d, valueOf('doc', o.id, d.id), op.value, val.value); });
    }
    function preview() { if(val) { op.style.display = ''; valBox.style.display = op.value === 'empty' ? 'none' : ''; count.textContent = found().length + L(' documentos cumplen la condición', ' documents match'); } }
    sel.addEventListener('change', ops); op.addEventListener('change', preview); ops();
    function apply(addTo) {
      var ids = found().map(function(o) { return o.id; });
      if(!addTo) { JQ.setAllActive('docs', false); }
      ids.forEach(function(id) { JQ.setActive('docs', id, true); });
      JQ.toast(ids.length + L(' documentos activados', ' documents activated'));
    }
    JQ.modal({icon: 'fa-filter', title: L('Activar datos por atributo', 'Activate data by attribute'),
      lead: L('Activa solo los documentos que cumplan una condición.', 'Activate only the documents that meet a condition.'),
      body: [JQ.field(L('Atributo', 'Attribute'), sel), JQ.field(L('Condición', 'Condition'), op), h('div', {class: 'form-group'}, [valBox]), count],
      buttons: [{label: L('Cancelar', 'Cancel')},
                {label: L('Añadir a los activos', 'Add to active'), onClick: function() { apply(true); }},
                {label: L('Activar', 'Activate'), primary: true, onClick: function() { apply(false); }}]});
  }

  /* ───────── cinta ───────── */
  function groupFor(scope) {
    var sc = scope === 'doc';
    return [
      {id: 'var-list-' + scope, icon: 'fa-list-alt', es: 'Lista de atributos de ' + (sc ? 'los datos' : 'códigos'), en: (sc ? 'Data' : 'Code') + ' attributes', action: function() { variableList(scope); }},
      {id: 'var-edit-' + scope, icon: 'fa-table', es: 'Editor de atributos de ' + (sc ? 'los datos' : 'códigos'), en: (sc ? 'Data' : 'Code') + ' attribute editor', action: function() { dataEditor(scope); }}
    ];
  }
  function extras(scope) {
    var sc = scope === 'doc';
    return {stack: true, items: [
      {id: 'var-imp-' + scope, icon: 'fa-file-import', es: 'Importar atributos de ' + (sc ? 'los datos' : 'códigos'), en: 'Import ' + (sc ? 'data' : 'code') + ' attributes', action: function() { importCSV(scope); }},
      {id: 'var-exp-' + scope, icon: 'fa-file-export', es: 'Exportar atributos de ' + (sc ? 'los datos' : 'códigos'), en: 'Export ' + (sc ? 'data' : 'code') + ' attributes', action: function() { X.ready.then(function() { exportCSV(scope); }); }},
      {id: 'var-stat-' + scope, icon: 'fa-chart-bar', es: 'Estadística de atributos de ' + (sc ? 'los datos' : 'códigos'), en: (sc ? 'Data' : 'Code') + ' attribute statistics', action: function() { X.ready.then(function() { variableStats(scope); }); }}
    ]};
  }
  /* Crear → Ver/editar → Buscar → Adicionales */
  JQ.defineTab('variables', [
    {items: [groupFor('doc')[0]]}, {items: [groupFor('code')[0]]},
    {items: [groupFor('doc')[1]]}, {items: [groupFor('code')[1]]},
    {items: [{id: 'var-activate', icon: 'fa-filter', es: 'Activar datos por atributo', en: 'Activate data by attribute', primary: false, action: function() { X.ready.then(activateByValue); }}]},
    extras('doc'), extras('code')
  ]);
})();
