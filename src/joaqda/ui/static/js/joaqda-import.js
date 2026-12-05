(function() {
  'use strict';
  var JQ = window.JQ, L = JQ.L, h = JQ.h, P = window.JQParsers;

  function readText(file) {
    return new Promise(function(resolve, reject) {
      var r = new FileReader();
      r.onerror = function() { reject(new Error(L('No se pudo leer el archivo', 'Could not read the file'))); };
      r.onload = function() {
        var bytes = new Uint8Array(r.result), text;
        try { text = new TextDecoder('utf-8', {fatal: true}).decode(bytes); }
        catch(e) { text = new TextDecoder('windows-1252').decode(bytes); }
        resolve(text.replace(/^\uFEFF/, ''));
      };
      r.readAsArrayBuffer(file);
    });
  }

  function baseName(f) { return f.name.replace(/\.[^.]+$/, '').slice(0, 100); }

  function textSource(accept, pasteLabel) {
    var file = h('input', {type: 'file', class: 'form-control-file', accept: accept});
    var paste = h('textarea', {class: 'form-control', rows: '5', placeholder: pasteLabel || L('…o pega el texto aquí', '…or paste the text here')});
    return {
      el: [JQ.field(L('Archivo de texto', 'Text file'), file), paste],
      file: file, paste: paste,
      getText: function() {
        if(file.files[0]) { return readText(file.files[0]); }
        return Promise.resolve(paste.value);
      },
      suggestedName: function() { return file.files[0] ? baseName(file.files[0]) : ''; }
    };
  }

  function runJobs(title, jobs) {
    var bar = h('div', {class: 'progress-bar', role: 'progressbar', style: 'width: 0%'});
    var line = h('p', {class: 'text-muted mb-2', text: ''});
    var errors = [];
    var m = JQ.modal({title: title, body: [line, h('div', {class: 'progress'}, bar)], buttons: []});
    var lastId = null;
    var chain = Promise.resolve();
    jobs.forEach(function(job, i) {
      chain = chain.then(function() {
        line.textContent = (i + 1) + ' / ' + jobs.length + ' · ' + job.name;
        return JQ.addHtmlDocument(job.name, job.html, job.description).then(function(r) {
          lastId = r.created;
        }, function(e) { errors.push(job.name + ': ' + (e.message || e)); });
      }).then(function() { bar.style.width = Math.round((i + 1) / jobs.length * 100) + '%'; });
    });
    return chain.then(function() {
      m.close();
      var ok = jobs.length - errors.length;
      if(errors.length) { JQ.toast(L('Importación con errores', 'Import finished with errors'), errors.slice(0, 5).join('\n'), true); }
      if(ok) {
        if(window.jqSaved) { window.jqSaved(L('Importados ', 'Imported ') + ok + L(' documento(s)', ' document(s)')); }
        if(lastId !== null && jobs.length === 1) { window.loadDocument(lastId); }
      }
      return ok;
    });
  }

  function previewTable(file) {
    var f = new FormData();
    f.append('file', file);
    return JQ.postForm(JQ.api('/table_preview'), f).then(function(r) { return r.sheets; });
  }

  function previewHtml(rows) {
    var tb = h('tbody');
    rows.slice(0, 6).forEach(function(r, i) {
      tb.appendChild(h('tr', {}, r.slice(0, 8).map(function(c) { return h(i === 0 ? 'th' : 'td', {text: String(c).slice(0, 40)}); })));
    });
    return h('div', {class: 'table-responsive jq-preview'}, h('table', {class: 'table table-sm table-bordered'}, tb));
  }

  function headers(rows) {
    return rows[0].map(function(c, i) { return String(c).trim() || ('Columna ' + P.columnLetter(i)); });
  }

  function tableDialog(title, intro, build) {
    var file = h('input', {type: 'file', class: 'form-control-file', accept: '.xlsx,.xlsm,.csv,.tsv,.txt'});
    var area = h('div');
    var state = {rows: null, sheetSel: null, sheets: null};
    var go;
    var m = JQ.modal({
      title: title, size: 'lg',
      body: [h('p', {text: intro}), JQ.field(L('Archivo de tabla (.xlsx, .csv, .tsv)', 'Table file (.xlsx, .csv, .tsv)'), file), area],
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Importar', 'Import'), primary: true, onClick: function() {
        if(!state.rows) { file.focus(); return false; }
        var jobs;
        try { jobs = go(); } catch(e) { JQ.toast(String(e.message || e), '', true); return false; }
        if(!jobs || !jobs.length) { JQ.toast(L('No hay nada que importar con esta configuración.', 'Nothing to import with this configuration.')); return false; }
        m.close();
        runJobs(title, jobs);
      }}]
    });
    file.addEventListener('change', function() {
      if(!file.files[0]) { return; }
      area.textContent = L('Leyendo…', 'Reading…');
      previewTable(file.files[0]).then(function(sheets) {
        state.sheets = sheets;
        area.innerHTML = '';
        function useSheet(i) {
          state.rows = sheets[i].rows;
          if(state.rows.length < 2) { JQ.toast(L('La hoja no tiene filas de datos.', 'The sheet has no data rows.'), '', true); }
          var cfg = h('div');
          area.querySelectorAll('.jq-cfg').forEach(function(n) { n.remove(); });
          cfg.className = 'jq-cfg';
          cfg.appendChild(previewHtml(state.rows));
          go = build(cfg, state, baseName(file.files[0]), sheets[i].name);
          area.appendChild(cfg);
        }
        if(sheets.length > 1) {
          var sel = JQ.select(sheets.map(function(s, i) { return [i, s.name + ' (' + s.rows.length + ')']; }), 0);
          sel.addEventListener('change', function() { useSheet(+sel.value); });
          area.appendChild(JQ.field(L('Hoja', 'Sheet'), sel));
        }
        useSheet(0);
      }, function(e) { area.textContent = ''; JQ.toast(L('No se pudo leer la tabla', 'Could not read the table'), String(e.message || e), true); });
    });
    return m;
  }

  function colSelect(rows, withNone, noneLabel) {
    var opts = headers(rows).map(function(t, i) { return [i, P.columnLetter(i) + ' · ' + t]; });
    if(withNone) { opts.unshift([-1, noneLabel]); }
    return JQ.select(opts, withNone ? -1 : 0);
  }

  function transcript(focus) {
    var src = textSource('.txt,.md,.srt,.vtt,.text', L('…o pega la transcripción aquí', '…or paste the transcript here'));
    var name = JQ.input('text', '', {maxlength: 100, placeholder: L('Nombre del documento (opcional)', 'Document name (optional)')});
    var info = h('p', {class: 'text-muted'});
    var update = function() {
      src.getText().then(function(t) {
        if(!t.trim()) { info.textContent = ''; return; }
        var r = P.transcriptToHtml(t);
        info.textContent = r.paragraphs + L(' intervenciones · hablantes: ', ' turns · speakers: ') + (r.speakers.join(', ') || L('ninguno detectado', 'none detected'));
      });
    };
    src.file.addEventListener('change', update); src.paste.addEventListener('input', update);
    JQ.modal({
      title: focus ? L('Transcripción de grupo focal', 'Focus group transcript') : L('Importar transcripción', 'Import transcript'),
      size: 'lg',
      body: [h('p', {class: 'jq-lead', text: L('Detecta «Hablante: texto» y marcas de tiempo.', 'Detects “Speaker: text” and time marks.')})]
        .concat(src.el, [JQ.field(L('Nombre', 'Name'), name), info]),
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Importar', 'Import'), primary: true, onClick: function(m) {
        return src.getText().then(function(t) {
          if(!t.trim()) { JQ.toast(L('Indica un archivo o pega el texto.', 'Choose a file or paste the text.')); return false; }
          var r = P.transcriptToHtml(t);
          var title = name.value.trim() || src.suggestedName() || L('Transcripción', 'Transcript');
          var desc = (focus ? L('Grupo focal. ', 'Focus group. ') : '') + (r.speakers.length ? L('Participantes: ', 'Participants: ') + r.speakers.join(', ') : '');
          m.close();
          return runJobs(title, [{name: title, html: '<h2>' + P.esc(title) + '</h2>' + r.html, description: desc}]).then(function() { return false; });
        });
      }}]
    });
  }

  var MEDIA = {
    image: {accept: '.png,.jpg,.jpeg,.gif,.webp,.bmp', es: 'Imágenes', en: 'Images'},
    audio: {accept: '.mp3,.m4a,.aac,.ogg,.oga,.wav,.flac', es: 'Audios', en: 'Audio files'},
    video: {accept: '.mp4,.m4v,.webm,.ogv,.mov', es: 'Videos', en: 'Videos'}
  };
  function media(kind) {
    var c = MEDIA[kind];
    var files = h('input', {type: 'file', class: 'form-control-file', accept: c.accept, multiple: kind === 'image' ? 'multiple' : null});
    files.multiple = true;
    var name = JQ.input('text', '', {maxlength: 100, placeholder: L('Solo con un archivo; si no, se usa el nombre del archivo', 'Only for a single file; otherwise the file name is used')});
    var desc = h('textarea', {class: 'form-control', rows: '2'});
    var transcript = h('textarea', {class: 'form-control', rows: '5', placeholder: L('Texto del documento: lo que se oye o se ve. Sobre él podrás aplicar códigos.', 'Document text: what is heard or seen. You can apply codes to it.')});
    var status = h('p', {class: 'text-muted'});
    JQ.modal({
      title: L(c.es, c.en), size: 'lg',
      body: [h('p', {class: 'jq-lead', text: L('El archivo queda en el proyecto; los códigos van en el texto.', 'The file stays in the project; codes go on the text.')}),
             JQ.field(L('Archivos', 'Files'), files), JQ.field(L('Nombre', 'Name'), name), JQ.field(L('Descripción', 'Description'), desc),
             JQ.field(kind === 'image' ? L('Texto descriptivo', 'Descriptive text') : L('Transcripción', 'Transcript'), transcript), status],
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Importar', 'Import'), primary: true, onClick: function() {
        var list = [].slice.call(files.files);
        if(!list.length) { files.focus(); return false; }
        var chain = Promise.resolve(), done = 0, last = null;
        list.forEach(function(f, i) {
          chain = chain.then(function() {
            status.textContent = (i + 1) + ' / ' + list.length + ' · ' + f.name + ' 0%';
            var fd = new FormData();
            fd.append('file', f);
            fd.append('name', list.length === 1 && name.value.trim() ? name.value.trim() : f.name.replace(/\.[^.]+$/, '').slice(0, 100));
            fd.append('description', desc.value);
            fd.append('transcript', list.length === 1 ? transcript.value : '');
            return JQ.postForm(JQ.api('/media/new'), fd, function(p) { status.textContent = (i + 1) + ' / ' + list.length + ' · ' + f.name + ' ' + Math.round(p * 100) + '%'; })
              .then(function(r) { done++; last = r.created; });
          });
        });
        return chain.then(function() {
          if(window.jqSaved) { window.jqSaved(L('Importados ', 'Imported ') + done + L(' archivo(s) multimedia', ' media file(s)')); }
          if(JQ.reloadMedia) { JQ.reloadMedia().then(function() { if(last !== null) { window.loadDocument(last); } }); }
          return true;
        }, function(e) { status.textContent = ''; JQ.toast(L('No se pudo importar', 'Could not import'), String(e.message || e), true); return false; });
      }}]
    });
  }

  function survey(mode) {
    tableDialog(
      mode === 'question' ? L('Datos de encuesta: un documento por pregunta', 'Survey data: one document per question') : L('Datos de encuesta: un documento por encuestado', 'Survey data: one document per respondent'),
      L('Cada fila es un encuestado y cada columna una pregunta. Elige la columna de identificación y las columnas con respuestas abiertas; las demás columnas se guardan en la descripción como variables.',
        'Each row is a respondent and each column a question. Pick the ID column and the open-answer columns; the other columns are stored in the description as variables.'),
      function(cfg, state) {
        var idSel = colSelect(state.rows, true, L('(sin identificador: Encuestado 1, 2…)', '(no ID: Respondent 1, 2…)'));
        var cols = headers(state.rows);
        var box = h('div', {class: 'jq-checks'});

        cols.forEach(function(t, i) {
          var len = 0, n = 0;
          state.rows.slice(1, 40).forEach(function(r) { var v = String(r[i] || ''); if(v) { len += v.length; n++; } });
          var longText = n && len / n > 25;
          box.appendChild(h('label', {class: 'jq-check-row'}, [h('input', {type: 'checkbox', value: i, checked: longText ? true : null}), ' ' + P.columnLetter(i) + ' · ' + t]));
        });
        cfg.appendChild(JQ.field(L('Columna de identificación', 'ID column'), idSel));
        cfg.appendChild(h('label', {text: L('Columnas con respuestas abiertas', 'Open-answer columns')}));
        cfg.appendChild(box);
        return function() {
          var textCols = [].map.call(box.querySelectorAll('input:checked'), function(i) { return +i.value; });
          if(!textCols.length) { throw new Error(L('Marca al menos una columna de respuestas abiertas.', 'Tick at least one open-answer column.')); }
          return P.surveyToDocs(state.rows, {idCol: +idSel.value, textCols: textCols, mode: mode});
        };
      });
  }

  function excelTable() {
    tableDialog(L('Documentos de tabla Excel', 'Excel table documents'),
      L('Importa una hoja de cálculo como documentos de texto con los que puedas trabajar.', 'Import a spreadsheet as text documents you can work with.'),
      function(cfg, state, fname, sheetName) {
        var mode = JQ.select([['sheet', L('Toda la hoja como un documento (tabla)', 'Whole sheet as one document (table)')],
                              ['rows', L('Cada fila como un documento', 'Each row as a document')]], 'sheet');
        var nameCol = colSelect(state.rows, true, L('(nombrar «Fila 2», «Fila 3»…)', '(name “Row 2”, “Row 3”…)'));
        var colsBox = h('div', {class: 'jq-checks'});
        headers(state.rows).forEach(function(t, i) { colsBox.appendChild(h('label', {class: 'jq-check-row'}, [h('input', {type: 'checkbox', value: i, checked: true}), ' ' + P.columnLetter(i) + ' · ' + t])); });
        var rowsOpts = h('div', {style: 'display:none'}, [JQ.field(L('Columna para el nombre', 'Name column'), nameCol), h('label', {text: L('Columnas a incluir', 'Columns to include')}), colsBox]);
        mode.addEventListener('change', function() { rowsOpts.style.display = mode.value === 'rows' ? '' : 'none'; });
        cfg.appendChild(JQ.field(L('Convertir', 'Convert'), mode)); cfg.appendChild(rowsOpts);
        return function() {
          if(mode.value === 'sheet') {
            var title = fname + (sheetName && sheetName !== fname ? ' · ' + sheetName : '');
            return [{name: title, description: state.rows.length + L(' filas', ' rows'), html: '<h2>' + P.esc(title) + '</h2>' + P.tableToHtml(state.rows, true)}];
          }
          var cols = [].map.call(colsBox.querySelectorAll('input:checked'), function(i) { return +i.value; });
          if(!cols.length) { throw new Error(L('Marca al menos una columna.', 'Tick at least one column.')); }
          return P.rowsToDocs(state.rows, +nameCol.value, cols);
        };
      });
  }

  function social(kind) {
    var isYt = kind === 'youtube';
    var file = h('input', {type: 'file', class: 'form-control-file', accept: '.json,.jsonl,.ndjson,.csv,.xlsx,.tsv'});
    var title = JQ.input('text', '', {maxlength: 100, placeholder: isYt ? L('Título o dirección del vídeo', 'Video title or address') : L('Búsqueda o cuenta (ej. #habitanza)', 'Search or account (e.g. #topic)')});
    var mode = JQ.select([['one', L('Todo en un documento', 'Everything in one document')], ['each', L('Un documento por mensaje', 'One document per message')]], 'one');
    var info = h('p', {class: 'text-muted'});
    var items = null;
    file.addEventListener('change', function() {
      var f = file.files[0]; items = null; if(!f) { return; }
      info.textContent = L('Leyendo…', 'Reading…');
      var done = function(list) {
        items = P.normalizeSocial(list);
        info.textContent = items.length ? items.length + L(' mensajes reconocidos', ' messages recognised') : L('No se reconoció ningún mensaje con texto.', 'No messages with text were recognised.');
      };
      if(/\.(json|jsonl|ndjson)$/i.test(f.name)) {
        readText(f).then(function(t) { done(P.parseJSONItems(t)); }).catch(function(e) { info.textContent = ''; JQ.toast(L('JSON no válido', 'Invalid JSON'), String(e.message || e), true); });
      } else {
        previewTable(f).then(function(s) { done(P.rowsToObjects(s[0].rows)); }, function(e) { info.textContent = ''; JQ.toast(L('No se pudo leer', 'Could not read'), String(e.message || e), true); });
      }
    });
    JQ.modal({
      icon: isYt ? 'jq-brand-yt' : 'jq-brand-x', title: isYt ? L('Datos de YouTube', 'YouTube data') : L('Datos de X (Twitter)', 'X (Twitter) data'), size: 'lg',
      body: [h('p', {class: 'jq-lead', text: L('Usa una exportación que ya tengas (JSON o CSV).', 'Use an export you already have (JSON or CSV).')}),
             JQ.field(L('Archivo de exportación', 'Export file'), file), JQ.field(L('Nombre', 'Name'), title), JQ.field(L('Crear', 'Create'), mode), info],
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Importar', 'Import'), primary: true, onClick: function(m) {
        if(!items || !items.length) { file.focus(); return false; }
        var base = title.value.trim() || (isYt ? 'YouTube' : 'Twitter');
        var jobs = mode.value === 'one'
          ? [{name: base, description: items.length + L(' mensajes', ' messages'), html: '<h2>' + P.esc(base) + '</h2>' + P.socialToHtml(items)}]
          : items.slice(0, 500).map(function(it, i) { return {name: base + ' ' + (i + 1), description: it.date, html: P.socialToHtml([it])}; });
        m.close(); runJobs(m.el.querySelector('.modal-title').textContent, jobs);
        return false;
      }}]
    });
  }

  function webCollector() {
    var urls = h('textarea', {class: 'form-control', rows: '5', placeholder: 'https://…\nhttps://…'});
    JQ.modal({
      title: L('Datos de Web Collector', 'Web Collector data'), size: 'lg',
      body: [h('p', {class: 'jq-lead', text: L('Una dirección por línea. Se guarda solo el texto.', 'One address per line. Only the text is saved.')}),
             JQ.field(L('Direcciones', 'Addresses'), urls)],
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Capturar', 'Capture'), primary: true, onClick: function(m) {
        var list = urls.value.split('\n').map(function(s) { return s.trim(); }).filter(Boolean);
        if(!list.length) { urls.focus(); return false; }
        var jobs = [], errors = [], chain = Promise.resolve();
        list.forEach(function(u) {
          chain = chain.then(function() {
            return window.postJSON(JQ.api('/web_fetch'), {url: u}).then(function(r) {
              var stamp = new Date().toLocaleString(JQ.ES ? 'es' : undefined);
              jobs.push({name: r.title, description: r.url + ' · ' + stamp,
                         html: '<h2>' + P.esc(r.title) + '</h2><p><strong>' + L('Fuente', 'Source') + ':</strong> ' + P.esc(r.url) + ' · ' + P.esc(stamp) + '</p>' + r.html});
            }, function(e) { errors.push(u + ': ' + (e.message || e)); });
          });
        });
        window.showSpinner();
        return chain.then(function() {
          window.hideSpinner();
          if(errors.length) { JQ.toast(L('Algunas páginas no se pudieron capturar', 'Some pages could not be captured'), errors.join('\n'), true); }
          if(!jobs.length) { return false; }
          m.close(); runJobs(L('Web Collector', 'Web Collector'), jobs); return false;
        });
      }}]
    });
  }

  function structured() {
    var src = textSource('.txt,.md,.text');
    var marker = JQ.select([['hash', L('Líneas que empiezan con # (títulos)', 'Lines starting with # (headings)')],
                            ['caps', L('Líneas en MAYÚSCULAS', 'Lines in CAPITALS')], ['custom', L('Expresión regular propia', 'Custom regular expression')]], 'hash');
    var rx = JQ.input('text', '^==\\s*(.+?)\\s*==$', {style: 'display:none'});
    var info = h('p', {class: 'text-muted'});
    marker.addEventListener('change', function() { rx.style.display = marker.value === 'custom' ? '' : 'none'; update(); });
    function sections() { return src.getText().then(function(t) { return t.trim() ? P.splitStructured(t, marker.value, rx.value) : []; }); }
    function update() {
      sections().then(function(s) { info.textContent = s.length ? s.length + L(' documentos: ', ' documents: ') + s.slice(0, 5).map(function(x) { return x.title; }).join(' · ') + (s.length > 5 ? '…' : '') : ''; },
                      function(e) { info.textContent = e.message; });
    }
    src.file.addEventListener('change', update); src.paste.addEventListener('input', update); rx.addEventListener('input', update);
    JQ.modal({
      title: L('Texto estructurado', 'Structured text'), size: 'lg',
      body: [h('p', {class: 'jq-lead', text: L('Un documento por sección.', 'One document per section.')})]
        .concat(src.el, [JQ.field(L('Cada sección empieza en', 'Each section starts at'), marker), rx, info]),
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Importar', 'Import'), primary: true, onClick: function(m) {
        return sections().then(function(s) {
          if(!s.length) { JQ.toast(L('No se encontraron secciones.', 'No sections found.')); return false; }
          m.close();
          return runJobs(L('Texto estructurado', 'Structured text'), s.map(function(x) { return {name: x.title, description: '', html: P.sectionToHtml(x)}; })).then(function() { return false; });
        }, function(e) { JQ.toast(String(e.message), '', true); return false; });
      }}]
    });
  }

  function biblio(format) {
    var accept = {ris: '.ris,.txt', bibtex: '.bib,.bibtex,.txt', csv: '.csv,.tsv,.xlsx'}[format];
    var file = h('input', {type: 'file', class: 'form-control-file', accept: accept});
    var mode = JQ.select([['each', L('Un documento por referencia', 'One document per reference')], ['one', L('Toda la bibliografía en un documento', 'Whole bibliography in one document')]], 'each');
    var info = h('p', {class: 'text-muted'});
    var refs = null;
    file.addEventListener('change', function() {
      var f = file.files[0]; refs = null; if(!f) { return; }
      var done = function(r) { refs = r; info.textContent = r.length ? r.length + L(' referencias reconocidas', ' references recognised') : L('No se reconoció ninguna referencia.', 'No references recognised.'); };
      if(format === 'csv') { previewTable(f).then(function(s) { done(P.csvRowsToRefs(s[0].rows)); }, JQ.err(L('No se pudo leer', 'Could not read'))); }
      else { readText(f).then(function(t) { done(format === 'ris' ? P.parseRIS(t) : P.parseBibTeX(t)); }); }
    });
    var label = {ris: 'RIS (EndNote, Zotero, Mendeley)', bibtex: 'BibTeX', csv: L('CSV de Zotero', 'Zotero CSV')}[format];
    JQ.modal({
      title: L('Datos bibliográficos', 'Bibliographic data') + ': ' + label,
      body: [h('p', {class: 'jq-lead', text: L('Cada referencia se importa como texto codificable.', 'Each reference is imported as codable text.')}),
             JQ.field(L('Archivo', 'File'), file), JQ.field(L('Crear', 'Create'), mode), info],
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Importar', 'Import'), primary: true, onClick: function(m) {
        if(!refs || !refs.length) { file.focus(); return false; }
        var jobs = mode.value === 'one'
          ? [{name: baseName(file.files[0]) || L('Bibliografía', 'Bibliography'), description: refs.length + L(' referencias', ' references'), html: refs.map(P.refToHtml).join('')}]
          : refs.map(function(r) { return {name: P.refName(r), description: r.type, html: P.refToHtml(r)}; });
        m.close(); runJobs(L('Datos bibliográficos', 'Bibliographic data'), jobs); return false;
      }}]
    });
  }

  function createDoc(pasted) {
    var name = JQ.input('text', '', {maxlength: 100, required: 'required'});
    var text = h('textarea', {class: 'form-control', rows: pasted ? '12' : '6', placeholder: pasted ? L('Pega o escribe el texto…', 'Paste or type the text…') : L('Escribe aquí (los párrafos se separan con una línea en blanco)…', 'Type here (separate paragraphs with a blank line)…')});
    var m = JQ.modal({
      title: pasted ? L('Documento desde texto pegado', 'Document from pasted text') : L('Crear documento', 'Create document'), size: 'lg',
      body: [JQ.field(L('Nombre', 'Name'), name), JQ.field(L('Texto', 'Text'), text)],
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Crear', 'Create'), primary: true, onClick: function() {
        if(!name.value.trim()) { name.focus(); return false; }
        if(!text.value.trim()) { text.focus(); return false; }
        m.close();
        runJobs(L('Crear documento', 'Create document'), [{name: name.value.trim(), description: '', html: P.paragraphsHtml(text.value)}]);
        return false;
      }}]
    });
  }

  function convertText(mode) {
    var id = window.current_document;
    if(id === null || id === undefined) { JQ.toast(L('Abre primero el documento que quieres convertir.', 'Open the document you want to convert first.')); return; }
    var source = window.documents['' + id];
    window.showSpinner();
    window.getJSON('/api/project/' + window.project_id + '/document/' + id + '/contents').then(function(r) {
      window.hideSpinner();
      var doc = new DOMParser().parseFromString('<body>' + r.contents.map(function(c) { return c.contents; }).join('') + '</body>', 'text/html');
      var jobs = [], blocks = [].slice.call(doc.body.children);
      if(mode === 'headings') {
        var cur = null;
        blocks.forEach(function(b) {
          if(/^H[1-5]$/.test(b.tagName)) { cur = {name: b.textContent.trim().slice(0, 100) || 'Sección', html: ''}; jobs.push(cur); }
          if(!cur) { cur = {name: source.name + ' · ' + L('inicio', 'start'), html: ''}; jobs.push(cur); }
          cur.html += b.outerHTML;
        });
        jobs = jobs.filter(function(j) { return j.html.replace(/<[^>]+>/g, '').trim(); });
      } else if(mode === 'paragraphs') {
        var items = [].slice.call(doc.body.querySelectorAll('p, li, blockquote')).filter(function(e) { return e.textContent.trim().length > 0; });
        jobs = items.slice(0, 500).map(function(e, i) { return {name: (e.textContent.trim().slice(0, 40) || ('Párrafo ' + (i + 1))), html: '<p>' + P.esc(e.textContent.trim()) + '</p>'}; });
      } else {
        var out = '';
        [].forEach.call(doc.body.querySelectorAll('p, li, blockquote, h1, h2, h3, h4, h5'), function(e) {
          var t = e.textContent.replace(/\s*\n\s*/g, ' ').replace(/[ \t\u00a0]+/g, ' ').trim();
          if(t) { var tag = /^H/.test(e.tagName) ? e.tagName.toLowerCase() : 'p'; out += '<' + tag + '>' + P.esc(t) + '</' + tag + '>'; }
        });
        jobs = [{name: source.name + ' · ' + L('normalizado', 'normalised'), html: out}];
      }
      if(!jobs.length) { JQ.toast(L('No se encontró nada que separar en este documento.', 'Nothing to split in this document.')); return; }
      if(jobs.length > 1) {
        JQ.confirm(L('Convertir texto', 'Convert text'), L('Se crearán ', 'This will create ') + jobs.length + L(' documentos nuevos a partir de «', ' new documents from “') + source.name + L('». El original no cambia.', '”. The original is not changed.'),
          L('Crear', 'Create'), function() { runJobs(L('Convertir texto', 'Convert text'), jobs.map(function(j) { return Object.assign({description: L('Derivado de ', 'Derived from ') + source.name}, j); })); return true; });
      } else { runJobs(L('Convertir texto', 'Convert text'), jobs.map(function(j) { return Object.assign({description: L('Derivado de ', 'Derived from ') + source.name}, j); })); }
    }).catch(function(e) { window.hideSpinner(); JQ.toast(L('No se pudo leer el documento', 'Could not read the document'), String(e.message || e), true); });
  }

  JQ.defineTab('import', [
    {items: [
      {id: 'imp-text', icon: 'fa-file-import', es: 'Textos, PDF, Tablas', en: 'Texts, PDF, Tables', primary: true, action: function() { window.createDocument(); }},
      {id: 'imp-trans', icon: 'fa-comment-dots', es: 'Transcripciones', en: 'Transcripts', menu: function() {
        return [{label: L('Transcripción de texto…', 'Text transcript…'), icon: 'fa-align-left', action: function() { transcript(false); }},
                {label: L('Subtítulos .srt / .vtt…', '.srt / .vtt subtitles…'), icon: 'fa-closed-captioning', action: function() { transcript(false); }}];
      }},
      {id: 'imp-focus', icon: 'fa-users', es: 'Grupos focales', en: 'Focus groups', menu: function() {
        return [{label: L('Transcripción de grupo focal…', 'Focus group transcript…'), icon: 'fa-users', action: function() { transcript(true); }}];
      }}
    ]},
    {items: [
      {id: 'imp-create', icon: 'fa-file-medical', es: 'Crear documento', en: 'Create document', menu: function() {
        return [{label: L('Documento nuevo…', 'New document…'), icon: 'fa-file', action: function() { createDoc(false); }},
                {label: L('Desde texto pegado…', 'From pasted text…'), icon: 'fa-paste', action: function() { createDoc(true); }}];
      }},
      {id: 'imp-convert', icon: 'fa-random', es: 'Convertir texto', en: 'Convert text', menu: function() {
        return [{label: L('Dividir el documento abierto por encabezados', 'Split the open document by headings'), icon: 'fa-heading', action: function() { convertText('headings'); }},
                {label: L('Un documento por párrafo', 'One document per paragraph'), icon: 'fa-paragraph', action: function() { convertText('paragraphs'); }},
                {label: L('Copia con el texto normalizado', 'Normalised text copy'), icon: 'fa-broom', action: function() { convertText('normalize'); }}];
      }}
    ]},
    {stack: true, items: [
      {id: 'imp-img', icon: 'fa-image', es: 'Imágenes', en: 'Images', action: function() { media('image'); }},
      {id: 'imp-aud', icon: 'fa-headphones', es: 'Audios', en: 'Audio', action: function() { media('audio'); }},
      {id: 'imp-vid', icon: 'fa-film', es: 'Videos', en: 'Videos', action: function() { media('video'); }}
    ]},
    {items: [
      {id: 'imp-survey', icon: 'fa-poll-h', es: 'Datos de encuesta', en: 'Survey data', menu: function() {
        return [{label: L('Un documento por encuestado…', 'One document per respondent…'), icon: 'fa-user', action: function() { survey('respondent'); }},
                {label: L('Un documento por pregunta…', 'One document per question…'), icon: 'fa-question', action: function() { survey('question'); }}];
      }}
    ]},
    {stack: true, items: [
      {id: 'imp-tw', icon: 'jq-brand-x', es: 'Datos de X (Twitter)', en: 'X (Twitter) data', action: function() { social('twitter'); }},
      {id: 'imp-yt', icon: 'jq-brand-yt', es: 'Datos de YouTube', en: 'YouTube data', action: function() { social('youtube'); }},
      {id: 'imp-web', icon: 'fa-globe', es: 'Datos de Web Collector', en: 'Web Collector data', action: webCollector}
    ]},
    {stack: true, items: [
      {id: 'imp-struct', icon: 'fa-stream', es: 'Texto estructurado', en: 'Structured text', action: structured},
      {id: 'imp-xls', icon: 'fa-file-excel', es: 'Documentos de tabla Excel', en: 'Excel table documents', action: excelTable},
      {id: 'imp-bib', icon: 'fa-book-reader', es: 'Datos bibliográficos', en: 'Bibliographic data', menu: function() {
        return [{label: 'RIS (EndNote, Zotero, Mendeley)…', icon: 'fa-file-alt', action: function() { biblio('ris'); }},
                {label: 'BibTeX…', icon: 'fa-file-alt', action: function() { biblio('bibtex'); }},
                {label: L('CSV de Zotero…', 'Zotero CSV…'), icon: 'fa-file-csv', action: function() { biblio('csv'); }}];
      }}
    ]}
  ]);

  var mediaByDoc = {}, pagesByDoc = {};
  JQ.mediaOf = function(docId) { return mediaByDoc[docId]; };
  /* Imágenes de página de un escaneo con OCR: {1: url, 2: url…} (no son multimedia reproducible). */
  JQ.pageImages = function(docId) { return pagesByDoc[docId]; };
  JQ.reloadMedia = function() {
    return window.getJSON('/api/project/' + window.project_id + '/media').then(function(r) {
      mediaByDoc = {}; pagesByDoc = {};
      r.media.forEach(function(m) {
        var pg = /^pagina-(\d+)\.jpe?g$/.exec(m.filename);
        if(pg) { (pagesByDoc[m.document_id] = pagesByDoc[m.document_id] || {})[+pg[1]] = JQ.url('/project/' + window.project_id + '/media/' + m.id); return; }
        mediaByDoc[m.document_id] = m;
      });
      if(JQ.decorateLists) { window.updateDocumentsList(); }
    }).catch(function() {   });
  };
  JQ.reloadMedia();
})();
