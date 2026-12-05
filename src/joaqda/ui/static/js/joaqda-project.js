(function() {
  'use strict';
  var JQ = window.JQ, L = JQ.L, h = JQ.h, X = JQ.X;
  var U = window.jq_urls || {};

  function fmtDate(iso) {
    var d = new Date(iso);
    if(isNaN(d.getTime())) { return iso || ''; }
    return d.toLocaleString(JQ.ES ? 'es' : undefined, {dateStyle: 'medium', timeStyle: 'short'});
  }
  JQ.fmtDate = fmtDate;

  /* El Diario vive en joaqda-journal.js (página de escritura con autoguardado). */
  function openLogbook() { if(JQ.journal) { JQ.journal.toggle(); } }

  function saveAs(docIds) {
    var name = JQ.input('text', window.project_name + (docIds ? '' : ' (copia)'), {maxlength: 200, required: 'required'});
    var info = docIds
      ? L(docIds.length + ' documento(s) activado(s) y todos tus códigos.', docIds.length + ' activated document(s) and all your codes.')
      : L('Una copia completa: documentos, códigos, memos y archivos.', 'A full copy: documents, codes, memos and files.');
    JQ.modal({
      icon: 'fa-copy', lead: info,
      title: docIds ? L('Proyecto desde documentos activados', 'Project from activated documents') : L('Guardar proyecto como', 'Save project as'),
      body: [JQ.field(L('Nombre', 'Name'), name)],
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Crear', 'Create'), primary: true, onClick: function(m) {
        if(!name.value.trim()) { name.focus(); return false; }
        window.showSpinner();
        return postJson(JQ.api('/save_as'), docIds ? {name: name.value.trim(), documents: docIds} : {name: name.value.trim()})
          .then(function(r) {
            window.hideSpinner();
            JQ.modal({title: L('Proyecto creado', 'Project created'), body: h('p', {text: L('Se creó «', 'Created “') + name.value.trim() + L('».', '”.')}),
              buttons: [{label: L('Quedarme aquí', 'Stay here')}, {label: L('Abrir el proyecto nuevo', 'Open the new project'), primary: true, onClick: function() {
                window.location.href = JQ.url('/project/' + r.project_id);
              }}]});
            return true;
          }, function(e) { window.hideSpinner(); JQ.toast(L('No se pudo crear el proyecto', 'Could not create the project'), String(e.message || e), true); return false; });
      }}]
    });
  }

  function postJson(path, data) { return window.postJSON(path, data); }

  function anonymize() {
    JQ.modal({
      icon: 'fa-user-secret', title: L('Guardar y anonimizar', 'Save and anonymise'),
      lead: L('Descarga una copia sin datos personales.', 'Download a copy without personal data.'),
      body: [
        JQ.points([['fa-user-slash', L('Autores pasan a «Usuario»', 'Authors become “Usuario”')],
                   ['fa-history', L('Sin historial de cambios', 'No change history')],
                   ['fa-link', L('Sin nombres de archivo ni rutas', 'No file names or paths')]]),
        JQ.note(L('El texto de los documentos no cambia: revisa si hay nombres propios.', 'Document text is unchanged: check for real names.'))
      ],
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Descargar', 'Download'), primary: true, onClick: function() {
        window.location.href = JQ.url('/project/' + window.project_id + '/export/anonymized.sqlite3');
      }}]
    });
  }

  function archive() {
    JQ.modal({
      icon: 'fa-archive', title: L('Archivar datos', 'Archive data'),
      lead: L('Descarga un .zip en formatos abiertos.', 'Download a .zip in open formats.'),
      body: [JQ.points([['fa-file-alt', L('Documentos en HTML', 'Documents as HTML')], ['fa-table', L('Códigos y incidentes en CSV', 'Codes and incidents as CSV')],
                        ['fa-sticky-note', L('Memos en Markdown', 'Memos as Markdown')], ['fa-database', L('Copia reimportable (.sqlite3)', 'Re-importable copy (.sqlite3)')]])],
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Descargar', 'Download'), primary: true, onClick: function() {
        window.location.href = JQ.url('/project/' + window.project_id + '/export/archive.zip');
      }}]
    });
  }

  function merge() {
    var file = h('input', {type: 'file', accept: '.sqlite3,.sqlite,.db'});
    var status = h('p', {class: 'text-muted'});
    var projectSel = null;
    var m = JQ.modal({
      icon: 'fa-code-branch', title: L('Fusionar proyectos', 'Merge projects'),
      lead: L('Suma otro proyecto a este.', 'Add another project to this one.'),
      body: [JQ.fileDrop(file, L('Elegir archivo .sqlite3 (o arrástralo aquí)', 'Choose a .sqlite3 file (or drop it here)')), status,
             JQ.note(L('Los códigos con la misma ruta se unifican.', 'Codes with the same path are unified.'))],
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Fusionar', 'Merge'), primary: true, onClick: function() {
        if(!file.files[0]) { file.focus(); return false; }
        var f = new FormData();
        f.append('file', file.files[0]);
        if(projectSel) { f.append('project_id', projectSel.value); }
        status.textContent = L('Fusionando…', 'Merging…');
        return JQ.postForm(JQ.api('/merge'), f).then(function(r) {
          if(r.projects) {
            projectSel = JQ.select(r.projects.map(function(p) { return [p.id, p.name]; }), r.projects[0].id);
            m.body.appendChild(JQ.field(L('El archivo tiene varios proyectos: elige uno', 'The file has several projects: pick one'), projectSel));
            status.textContent = '';
            return false;
          }
          JQ.modal({icon: 'fa-check', title: L('Fusión terminada', 'Merge finished'), body: JQ.points([
              ['fa-file-alt', r.documents + L(' documentos', ' documents')], ['fa-sticky-note', r.memos + ' memos'],
              ['fa-tag', r.tags_new + L(' códigos nuevos', ' new codes')], ['fa-compress-arrows-alt', r.tags_merged + L(' códigos unificados', ' unified codes')]]),
            buttons: [{label: L('Recargar proyecto', 'Reload project'), primary: true, onClick: function() { window.location.reload(); }}], onClose: function() { window.location.reload(); }});
          return true;
        }, function(e) { status.textContent = ''; JQ.toast(L('No se pudo fusionar', 'Could not merge'), String(e.message || e), true); return false; });
      }}]
    });
  }

  function externalForm(entry) {
    var name = JQ.input('text', entry ? entry.name : '', {maxlength: 200, required: 'required'});
    var loc = JQ.input('text', entry ? entry.location : '', {maxlength: 1000, placeholder: 'https://…  /  D:\\Entrevistas\\video.mp4'});
    var kind = JQ.select([['audio', L('Audio', 'Audio')], ['video', L('Video', 'Video')], ['image', L('Imagen', 'Image')], ['pdf', 'PDF'], ['other', L('Otro', 'Other')]], entry ? entry.kind : 'video');
    var desc = h('textarea', {class: 'form-control', rows: '3'}); desc.value = entry ? entry.description : '';
    JQ.modal({
      icon: 'fa-link', title: entry ? L('Editar archivo externo', 'Edit external file') : L('Vincular archivo', 'Link file'),
      lead: L('Solo se guarda dónde está, no el archivo.', 'Only its location is saved, not the file.'),
      body: [JQ.field(L('Nombre', 'Name'), name), JQ.field(L('Ubicación', 'Location'), loc, L('Ruta o dirección web', 'Path or web address')),
             JQ.field(L('Tipo', 'Type'), kind), JQ.field(L('Nota (opcional)', 'Note (optional)'), desc)],
      buttons: [{label: L('Cancelar', 'Cancel')}, {label: L('Guardar', 'Save'), primary: true, onClick: function() {
        if(!name.value.trim() || !loc.value.trim()) { (name.value.trim() ? loc : name).focus(); return false; }
        return X.update(function(d) {
          if(entry) {
            d.external.forEach(function(x) { if(x.id === entry.id) { x.name = name.value.trim(); x.location = loc.value.trim(); x.kind = kind.value; x.description = desc.value.trim(); } });
          } else {
            d.external.push({id: X.nextId(d.external), name: name.value.trim(), location: loc.value.trim(), kind: kind.value, description: desc.value.trim(), date: new Date().toISOString()});
          }
        }).then(function() { return true; }, JQ.err(L('No se pudo guardar', 'Could not save')));
      }}]
    });
  }

  function manageExternal() {
    var box = h('div');
    function render() {
      box.innerHTML = '';
      var list = X.data ? X.data.external : [];
      if(!list.length) { box.appendChild(h('p', {class: 'text-muted', text: L('No hay archivos externos vinculados.', 'No external files linked.')})); return; }
      var tb = h('tbody');
      list.forEach(function(e) {
        var isUrl = /^https?:\/\//i.test(e.location);
        tb.appendChild(h('tr', {}, [
          h('td', {}, [h('strong', {text: e.name}), h('br'), h('small', {class: 'text-muted', text: e.description})]),
          h('td', {text: e.kind}),
          h('td', {}, [isUrl ? h('a', {href: e.location, target: '_blank', rel: 'noopener noreferrer', text: e.location}) : h('code', {text: e.location})]),
          h('td', {class: 'text-nowrap'}, [
            h('button', {type: 'button', class: 'btn btn-sm btn-outline-secondary mr-1', text: L('Editar', 'Edit'), onclick: function() { externalForm(e); }}),
            h('button', {type: 'button', class: 'btn btn-sm btn-outline-danger', text: L('Quitar', 'Remove'), onclick: function() {
              X.update(function(d) { d.external = d.external.filter(function(x) { return x.id !== e.id; }); }).then(render, JQ.err(L('No se pudo quitar', 'Could not remove')));
            }})
          ])
        ]));
      });
      box.appendChild(h('div', {class: 'table-responsive'}, h('table', {class: 'table table-sm'}, [
        h('thead', {}, h('tr', {}, [L('Archivo', 'File'), L('Tipo', 'Type'), L('Ubicación', 'Location'), ''].map(function(t) { return h('th', {text: t}); }))), tb])));
    }
    X.ready.then(render); X.onChange(render);
    JQ.modal({icon: 'fa-paperclip', title: L('Archivos externos', 'External files'), size: 'xl', body: box,
      buttons: [{label: L('Cerrar', 'Close')}, {label: L('Vincular archivo', 'Link file'), primary: true, onClick: function() { externalForm(null); return false; }}]});
  }

  var multiuser = !!U.multiuser;
  var hasDocsActive = function() { return JQ.activeDocIds().length === 0; };

  JQ.defineTab('home', [
    {items: [
      {id: 'new-project', icon: 'fa-folder-plus', es: 'Nuevo proyecto', en: 'New project', href: U.new_project},
      {id: 'open-project', icon: 'fa-folder-open', es: 'Abrir proyecto', en: 'Open project', menu: function() {
        return [
          {label: L('Mis proyectos', 'My projects'), icon: 'fa-list', href: U.index},
          {label: L('Abrir un archivo de proyecto (.sqlite3)…', 'Open a project file (.sqlite3)…'), icon: 'fa-file-import', href: U.import_project}
        ];
      }}
    ]},
    {stack: true, items: [
      {id: 'undo', icon: 'fa-undo', es: 'Deshacer (Ctrl+Z)', en: 'Undo (Ctrl+Z)', disabled: function() { return !(JQ.undo && JQ.undo.canUndo()); }, action: function() { JQ.undo.undo(); }},
      {id: 'redo', icon: 'fa-redo', es: 'Rehacer (Ctrl+Y)', en: 'Redo (Ctrl+Y)', disabled: function() { return !(JQ.undo && JQ.undo.canRedo()); }, action: function() { JQ.undo.redo(); }}
    ]},
    {items: [
      {id: 'view-docs', icon: 'fa-file-alt', es: 'Visor de datos', en: 'Data viewer', action: function() { JQ.toggleView('documents'); }, pressed: function() { return JQ.view.documents; }},
      {id: 'view-codes', icon: 'fa-tags', es: 'Visor de códigos', en: 'Code viewer', action: function() { JQ.toggleView('tags'); }, pressed: function() { return JQ.view.tags; }},
      {id: 'view-memos', icon: 'fa-sticky-note', es: 'Visor de memos', en: 'Memo viewer', action: function() { JQ.toggleView('memos'); }, pressed: function() { return JQ.view.memos; }},
      {id: 'view-reader', icon: 'fa-book-open', es: 'Visor de documento', en: 'Document viewer', action: function() { JQ.toggleView('reader'); }, pressed: function() { return JQ.view.reader; }}
    ]},
    {items: [
      {id: 'retrieved', icon: 'fa-layer-group', es: 'Incidentes recuperados', en: 'Retrieved incidents', action: function() { JQ.retrieve(); },
       hint: ['Muestra los incidentes de los códigos y documentos activados', 'Shows the incidents of the activated codes and documents']},
      {id: 'layouts', icon: 'fa-th-large', es: 'Diseños de ventana', en: 'Window layouts', menu: function() {
        return [
          {label: L('Todos los paneles', 'All panels'), icon: 'fa-columns', action: function() { JQ.setLayout('all'); }},
          {label: L('Documentos y visor', 'Documents and browser'), icon: 'fa-file-alt', action: function() { JQ.setLayout('docs'); }},
          {label: L('Códigos y visor', 'Codes and browser'), icon: 'fa-tags', action: function() { JQ.setLayout('codes'); }},
          {label: L('Solo el visor', 'Browser only'), icon: 'fa-expand', action: function() { JQ.setLayout('reader'); }},
          {label: L('Solo las listas', 'Lists only'), icon: 'fa-list', action: function() { JQ.setLayout('side'); }}
        ];
      }}
    ]},
    {items: [{id: 'logbook', icon: 'fa-book', es: 'Diario', en: 'Logbook', action: openLogbook}]},
    {items: [
      {id: 'teamwork', icon: 'fa-users', es: 'Trabajo en equipo', en: 'Teamwork', menu: function() {
        return [
          {label: L('Panel del equipo…', 'Team panel…'), icon: 'fa-users', action: function() { if(JQ.team) { JQ.team.open(); } }},
          {label: L('Administrar colaboradores…', 'Manage collaborators…'), icon: 'fa-user-friends', disabled: !multiuser, action: function() { window.showMembers(); }},
          {sep: true},
          {label: L('Exportar proyecto para un colega', 'Export project for a colleague'), icon: 'fa-file-export', href: U.export_sqlite},
          {label: L('Importar proyecto de un colega…', 'Import a colleague\'s project…'), icon: 'fa-file-import', href: U.import_project}
        ];
      }}
    ]}
  ]);

  JQ.defineTab('project', [
    {stack: true, items: [
      {id: 'save-as', icon: 'fa-save', es: 'Guardar proyecto como', en: 'Save project as', action: function() { saveAs(null); }},
      {id: 'anonymise', icon: 'fa-user-secret', es: 'Guardar y anonimizar proyecto', en: 'Save and anonymise project', action: anonymize},
      {id: 'from-docs', icon: 'fa-file-medical', es: 'Proyecto desde documentos activados', en: 'Project from activated documents',
       disabled: hasDocsActive, action: function() { saveAs(JQ.activeDocIds()); }}
    ]},
    {items: [{id: 'merge', icon: 'fa-code-branch', es: 'Fusionar proyectos', en: 'Merge projects', action: merge}]},
    {items: [
      {id: 'external', icon: 'fa-link', es: 'Archivos externos', en: 'External files', menu: function() {
        return [
          {label: L('Vincular archivo externo…', 'Link external file…'), icon: 'fa-plus', action: function() { externalForm(null); }},
          {label: L('Administrar archivos externos…', 'Manage external files…'), icon: 'fa-list', action: manageExternal}
        ];
      }},
      {id: 'archive', icon: 'fa-archive', es: 'Archivar datos', en: 'Archive data', action: archive}
    ]}
  ]);
})();
