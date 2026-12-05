/* Trabajo en equipo (panel único).
 *  · Interruptor Personal / Colaborativo: se puede activar o desactivar cuando se quiera; no cambia el contenido.
 *  · Equipo: crear claves, invitar a una persona, unirse con una invitación.
 *  · Paquetes: exportar tu trabajo e importar el de otra persona (cifrado y firmado; se fusiona elemento a elemento).
 *  · Copias de seguridad cifradas: ahora, automáticas, y recuperación (se aplica al reiniciar la aplicación).
 * Una sola contraseña por sesión se usa para claves, paquetes y copias; nunca se guarda en el servidor.
 */
(function() {
  'use strict';
  var JQ = window.JQ;
  if(!JQ || !JQ.modal) { return; }
  var L = JQ.L, h = JQ.h;
  var base = function() { return '/api/project/' + window.project_id + '/team'; };

  function toB64(buf) {
    var bytes = new Uint8Array(buf), s = '', i, step = 0x8000;
    for(i = 0; i < bytes.length; i += step) { s += String.fromCharCode.apply(null, bytes.subarray(i, i + step)); }
    return btoa(s);
  }
  function fromB64(text) {
    var bin = atob(text), out = new Uint8Array(bin.length), i;
    for(i = 0; i < bin.length; i++) { out[i] = bin.charCodeAt(i); }
    return out;
  }
  function download(name, b64) {
    var url = URL.createObjectURL(new Blob([fromB64(b64)], {type: 'application/octet-stream'}));
    var a = h('a', {href: url, download: name});
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function() { URL.revokeObjectURL(url); }, 4000);
  }
  function readFile(file) {
    return new Promise(function(ok, fail) {
      var r = new FileReader();
      r.onload = function() { ok(toB64(r.result)); };
      r.onerror = function() { fail(new Error(L('No se pudo leer el archivo', 'Could not read the file'))); };
      r.readAsArrayBuffer(file);
    });
  }
  // ApiError already carries the server's message
  function call(path, data) { return window.postJSON(path, data); }
  function btn(label, fn, kind) {
    return h('button', {type: 'button', class: 'btn btn-sm ' + (kind || 'btn-outline-secondary'), text: label, onclick: fn});
  }
  function section(title, children) {
    return h('section', {class: 'jq-team-sec'}, [h('h6', {text: title})].concat(children));
  }
  function fmtDate(iso) {
    try { return new Date(iso).toLocaleString(JQ.ES ? 'es' : 'en', {dateStyle: 'medium', timeStyle: 'short'}); }
    catch(e) { return iso; }
  }

  function modeSwitch(on, onChange) {
    var input = h('input', {type: 'checkbox', role: 'switch', id: 'jq-team-switch'});
    input.checked = !!on;
    input.addEventListener('change', function() { onChange(input.checked); });
    return {
      input: input,
      el: h('label', {class: 'jq-switch', for: 'jq-team-switch'}, [
        input, h('span', {class: 'jq-switch-track', 'aria-hidden': 'true'}),
        h('span', {class: 'jq-switch-label', text: L('Proyecto colaborativo', 'Collaborative project')})
      ])
    };
  }

  function summary(rep) {
    var lines = [
      L('Nuevos: ', 'New: ') + rep.added + ' · ' + L('Actualizados: ', 'Updated: ') + rep.updated + ' · ' +
        L('Eliminados: ', 'Deleted: ') + rep.deleted
    ];
    (rep.conflicts || []).forEach(function(c) {
      lines.push(L('Conflicto en ', 'Conflict in ') + c.kind + ' «' + c.label + '»: ' +
        (c.kept === 'remote' ? L('se quedó la versión de ', 'kept the version by ') + c.remote_author + L(' (más reciente; la tuya ya no está)', ' (newer; yours is gone)')
                             : L('se conservó la tuya; la de ', 'kept yours; the one by ') + c.remote_author + L(' era anterior', ' was older')));
    });
    (rep.skipped || []).forEach(function(s) { lines.push(L('Omitido: ', 'Skipped: ') + s.kind + ' «' + s.label + '»'); });
    return lines;
  }

  function open() {
    window.getJSON(base()).then(function(st) {
      var pass = JQ.input('password', '', {autocomplete: 'off', placeholder: L('Contraseña (mín. 8 caracteres)', 'Passphrase (min. 8 characters)')});
      var name = JQ.input('text', st.member || '', {maxlength: 60, autocomplete: 'name'});
      var nameFld = JQ.field(L('Tu nombre en el equipo', 'Your name in the team'), name,
        L('Es el nombre que verán tus compañeros junto a todo lo que hagas.', 'This is the name your teammates will see next to everything you do.'));
      var hint = h('p', {class: 'jq-hint'});
      var tools = h('div', {class: 'jq-team-tools'});
      var passFld = JQ.field(L('Contraseña de equipo y copias', 'Team and backups passphrase'), pass,
        L('Se pide en cada sesión y no se guarda en ningún sitio. Si la pierdes, no hay forma de recuperar lo que cifró.',
          'Asked every session and stored nowhere. If you lose it, whatever it encrypted cannot be recovered.'));
      var state = {keys: null, backups: null, live: null};

      function need() {
        if(pass.value.length < 8) {
          pass.focus();
          JQ.toast(L('Escribe la contraseña (mínimo 8 caracteres)', 'Enter the passphrase (at least 8 characters)'), '', true);
          return false;
        }
        return true;
      }
      function done(msg) { return function() { JQ.toast(msg, '', false); }; }

      function renderTools() {
        tools.textContent = '';
        if(!st.enabled) { passFld.hidden = true; return; }
        passFld.hidden = false;
        tools.appendChild(renderTeam());
        if(state.keys) { tools.appendChild(renderLive()); }
        tools.appendChild(renderBackups());
      }

      function renderTeam() {
        var kids = [];
        if(state.keys === null) {
          kids.push(h('p', {class: 'jq-hint', text: L('Comprobando…', 'Checking…')}));
        } else if(!state.keys) {
          var invFile = JQ.input('file', '', {accept: '.jqinvite'});
          var invPass = JQ.input('password', '', {autocomplete: 'off', placeholder: L('Contraseña de la invitación', 'Invitation passphrase')});
          kids.push(h('p', {class: 'jq-hint', text: L('Aún no hay claves de equipo en este equipo informático. Si eres la primera persona, créalas; si te invitaron, únete con la invitación.',
            'There are no team keys on this computer yet. If you are the first person, create them; if you were invited, join with the invitation.')}));
          kids.push(btn(L('Crear claves del equipo', 'Create team keys'), function() {
            if(!need()) { return; }
            call(base() + '/keys', {action: 'create', passphrase: pass.value}).then(function() { state.keys = true; renderTools(); done(L('Claves creadas', 'Keys created'))(); }, JQ.err(L('No se pudieron crear', 'Could not create')));
          }, 'btn-primary'));
          kids.push(h('hr'));
          kids.push(JQ.field(L('Invitación recibida', 'Received invitation'), invFile));
          kids.push(JQ.field(L('Contraseña de la invitación', 'Invitation passphrase'), invPass));
          kids.push(btn(L('Unirme al equipo', 'Join the team'), function() {
            if(!need() || !invFile.files[0]) { return; }
            readFile(invFile.files[0]).then(function(b64) {
              return call(base() + '/keys', {action: 'join', passphrase: pass.value, file: b64, invite_passphrase: invPass.value});
            }).then(function() { state.keys = true; return window.getJSON(base()); }).then(function(s2) { st = s2; renderTools(); done(L('Te has unido al equipo', 'You joined the team'))(); },
              JQ.err(L('No se pudo unir', 'Could not join')));
          }));
        } else {
          var invPass2 = JQ.input('password', '', {autocomplete: 'off', placeholder: L('Contraseña para la invitación', 'Passphrase for the invitation')});
          var imp = JQ.input('file', '', {accept: '.jqpack'});
          var out = h('div', {class: 'jq-team-report', 'aria-live': 'polite'});
          kids.push(h('div', {class: 'jq-team-row'}, [
            btn(L('Exportar mi trabajo (.jqpack)', 'Export my work (.jqpack)'), function() {
              if(!need()) { return; }
              call(base() + '/package', {action: 'export', passphrase: pass.value}).then(function(r) {
                download(r.name, r.file);
                done(L('Paquete exportado: ', 'Package exported: ') + r.elements + L(' elementos', ' elements'))();
              }, JQ.err(L('No se pudo exportar', 'Could not export')));
            }, 'btn-primary')
          ]));
          kids.push(h('hr'));
          kids.push(JQ.field(L('Importar el paquete de otra persona', 'Import another person\'s package'), imp,
            L('Antes de fusionar se hace una copia de seguridad automática.', 'An automatic backup is made before merging.')));
          kids.push(btn(L('Importar y fusionar', 'Import and merge'), function() {
            if(!need() || !imp.files[0]) { return; }
            readFile(imp.files[0]).then(function(b64) {
              return call(base() + '/package', {action: 'import', passphrase: pass.value, file: b64});
            }).then(function(rep) {
              out.textContent = '';
              summary(rep).forEach(function(line) { out.appendChild(h('div', {text: line})); });
              loadBackups();
              done(L('Fusión terminada', 'Merge finished'))();
              if(rep.added || rep.updated || rep.deleted) {
                out.appendChild(h('div', {class: 'jq-hint', text: L('Recarga la página para ver los cambios.', 'Reload the page to see the changes.')}));
              }
            }, JQ.err(L('No se pudo importar', 'Could not import')));
          }));
          kids.push(out);
          kids.push(h('hr'));
          kids.push(JQ.field(L('Invitar a una persona', 'Invite a person'), invPass2,
            L('Envía el archivo por un canal y la contraseña por otro.', 'Send the file by one channel and the passphrase by another.')));
          kids.push(btn(L('Crear invitación (.jqinvite)', 'Create invitation (.jqinvite)'), function() {
            if(!need()) { return; }
            call(base() + '/keys', {action: 'invite', passphrase: pass.value, invite_passphrase: invPass2.value}).then(function(r) {
              download('equipo.jqinvite', r.file);
            }, JQ.err(L('No se pudo crear', 'Could not create')));
          }));
        }
        return section(L('Equipo y paquetes', 'Team and packages'), kids);
      }

      function renderLive() {
        var lv = state.live || {running: false, peers: [], presence: {}, feed: []}, kids = [];
        var port = JQ.input('number', lv.port || 8890, {min: 1024, max: 65535, style: 'width:7rem'});
        var addr = JQ.input('text', '', {placeholder: L('192.168.1.5:8890', '192.168.1.5:8890')});
        kids.push(h('p', {class: 'jq-hint', text: L(
          'Sincroniza en segundo plano con tus compañeros mientras estéis conectados a la vez (misma red, VPN o un puerto abierto). No pasa por ningún servidor: solo viajan mensajes cifrados y firmados por el equipo.',
          'Syncs in the background with your teammates while you are connected at the same time (same network, VPN or an open port). It goes through no server: only messages encrypted and signed by the team travel.')}));
        if(!lv.running) {
          kids.push(h('div', {class: 'jq-team-row'}, [
            h('label', {for: 'jq-live-port', text: L('Puerto', 'Port')}), (port.id = 'jq-live-port', port),
            btn(L('Conectar con el equipo', 'Connect with the team'), function() {
              if(!need()) { return; }
              call(base() + '/live', {action: 'start', passphrase: pass.value, port: parseInt(port.value, 10), peers: (lv.peers || []).map(function(p) { return p.address; })}).then(function(r) { state.live = r; startPoll(); renderTools(); }, JQ.err(L('No se pudo conectar', 'Could not connect')));
            }, 'btn-primary')
          ]));
        } else {
          kids.push(h('div', {class: 'jq-team-row'}, [
            h('span', {class: 'jq-live-dot is-on', 'aria-hidden': 'true'}),
            h('span', {text: L('Conectado · escuchando en el puerto ', 'Connected · listening on port ') + lv.port}),
            btn(L('Desconectar', 'Disconnect'), function() {
              call(base() + '/live', {action: 'stop'}).then(function(r) { state.live = r; renderTools(); updateChip(r); }, JQ.err(L('No se pudo desconectar', 'Could not disconnect')));
            })
          ]));
          var list = h('ul', {class: 'jq-team-list'});
          lv.peers.forEach(function(p) {
            list.appendChild(h('li', {}, [
              h('span', {text: p.address + ' · ' + (p.ok === null ? L('esperando…', 'waiting…') : (p.ok ? L('sincronizado', 'in sync') : L('sin conexión: ', 'offline: ') + p.error))}),
              btn(L('Quitar', 'Remove'), function() {
                call(base() + '/live', {action: 'remove_peer', address: p.address}).then(function(r) { state.live = r; renderTools(); }, JQ.err(L('No se pudo quitar', 'Could not remove')));
              })
            ]));
          });
          kids.push(list);
          kids.push(h('div', {class: 'jq-team-row'}, [addr, btn(L('Añadir compañero', 'Add teammate'), function() {
            if(!addr.value.trim()) { addr.focus(); return; }
            call(base() + '/live', {action: 'add_peer', address: addr.value.trim()}).then(function(r) { state.live = r; renderTools(); }, JQ.err(L('No se pudo añadir', 'Could not add')));
          })]));
          var names = Object.keys(lv.presence || {});
          if(names.length) {
            var pl = h('ul', {class: 'jq-team-list'});
            names.forEach(function(n) {
              var pr = lv.presence[n];
              pl.appendChild(h('li', {}, [
                h('span', {}, [h('span', {class: 'jq-live-dot' + (pr.online ? ' is-on' : ''), 'aria-hidden': 'true'}), h('strong', {text: ' ' + n}),
                  h('span', {text: pr.online ? (pr.action ? ' · ' + pr.action : '') + (pr.doc ? ' · ' + pr.doc : '') : ' · ' + L('desconectado', 'away')})])
              ]));
            });
            kids.push(h('h6', {class: 'jq-team-sub', text: L('Ahora mismo', 'Right now')}));
            kids.push(pl);
          }
          if(lv.feed && lv.feed.length) {
            kids.push(h('h6', {class: 'jq-team-sub', text: L('Últimos cambios', 'Latest changes')}));
            var fl = h('ul', {class: 'jq-team-list'});
            lv.feed.slice(0, 6).forEach(function(f) { fl.appendChild(h('li', {}, [h('span', {text: fmtDate(new Date(f.when * 1000).toISOString()) + ' · ' + f.text})])); });
            kids.push(fl);
          }
        }
        return section(L('Conexión directa en tiempo real', 'Direct real-time connection'), kids);
      }

      function renderBackups() {
        var b = state.backups, kids = [];
        if(!b) { return section(L('Copias de seguridad', 'Backups'), [h('p', {class: 'jq-hint', text: L('Comprobando…', 'Checking…')})]); }
        if(!b.available) {
          return section(L('Copias de seguridad', 'Backups'), [h('p', {class: 'jq-hint', text: L('Solo disponibles en la versión de escritorio.', 'Only available in the desktop version.')})]);
        }
        var minutes = JQ.select([[15, L('cada 15 minutos', 'every 15 minutes')], [60, L('cada hora', 'every hour')], [240, L('cada 4 horas', 'every 4 hours')], [1440, L('cada día', 'every day')]], 60);
        kids.push(h('p', {class: 'jq-hint', text: b.auto
          ? L('Copias automáticas activas', 'Automatic backups on') + (b.last_ok ? ' · ' + L('última: ', 'last: ') + fmtDate(b.last_ok) : '') + (b.last_error ? ' · ' + b.last_error : '')
          : L('Las copias están cifradas y se guardan junto a tus datos (se conservan 7 diarias, 4 semanales y 6 mensuales). Activa las automáticas en cada sesión.',
              'Backups are encrypted and kept next to your data (7 daily, 4 weekly and 6 monthly are kept). Turn automatic ones on each session.')}));
        kids.push(h('div', {class: 'jq-team-row'}, [
          btn(L('Copiar ahora', 'Back up now'), function() {
            if(!need()) { return; }
            call(base() + '/backups', {action: 'create', passphrase: pass.value}).then(function(r) { state.backups = r; renderTools(); done(L('Copia creada', 'Backup created'))(); }, JQ.err(L('No se pudo copiar', 'Could not back up')));
          }, 'btn-primary'),
          minutes,
          b.auto
            ? btn(L('Parar automáticas', 'Stop automatic'), function() {
                call(base() + '/backups', {action: 'stop', passphrase: pass.value || 'x'.repeat(8)}).then(function(r) { state.backups = r; renderTools(); }, JQ.err(L('No se pudo parar', 'Could not stop')));
              })
            : btn(L('Activar automáticas', 'Turn on automatic'), function() {
                if(!need()) { return; }
                call(base() + '/backups', {action: 'auto', passphrase: pass.value, minutes: parseInt(minutes.value, 10)}).then(function(r) { state.backups = r; renderTools(); done(L('Copias automáticas activadas', 'Automatic backups on'))(); }, JQ.err(L('No se pudo activar', 'Could not turn on')));
              })
        ]));
        if(b.restore_pending) {
          kids.push(h('p', {class: 'jq-team-warn', text: L('Hay una recuperación preparada: se aplicará al cerrar y volver a abrir JoaQDA. Se conserva una copia de lo que tienes ahora.',
            'A restore is ready: it will be applied the next time you close and reopen JoaQDA. A copy of what you have now is kept.')}));
        }
        if(b.backups.length) {
          var list = h('ul', {class: 'jq-team-list'});
          b.backups.slice(0, 8).forEach(function(bk) {
            list.appendChild(h('li', {}, [
              h('span', {text: fmtDate(bk.when) + ' · ' + Math.max(1, Math.round(bk.size / 1024)) + ' KB'}),
              btn(L('Recuperar…', 'Restore…'), function() {
                if(!need()) { return; }
                JQ.confirm(L('Recuperar esta copia', 'Restore this backup'),
                  L('Se preparará la copia del ', 'The backup of ') + fmtDate(bk.when) + L('. Se aplicará al reiniciar JoaQDA y lo que tienes ahora se guarda aparte, así que no se pierde nada.',
                    ' will be prepared. It is applied when JoaQDA restarts and what you have now is kept aside, so nothing is lost.'),
                  L('Preparar recuperación', 'Prepare restore'), function() {
                    return call(base() + '/backups', {action: 'restore', passphrase: pass.value, name: bk.name}).then(function(r) { state.backups = r; renderTools(); return true; },
                      function(e) { JQ.err(L('No se pudo preparar', 'Could not prepare'))(e); return true; });
                  });
              })
            ]));
          });
          kids.push(list);
        } else {
          kids.push(h('p', {class: 'jq-hint', text: L('Todavía no hay copias.', 'No backups yet.')}));
        }
        return section(L('Copias de seguridad', 'Backups'), kids);
      }

      function loadBackups() {
        return window.getJSON(base() + '/backups').then(function(b) { state.backups = b; renderTools(); }, function() {});
      }
      function loadLive() {
        return window.getJSON(base() + '/live').then(function(r) { state.live = r; renderTools(); }, function() {});
      }
      var panelPoll = setInterval(function() { if(!document.body.contains(tools)) { clearInterval(panelPoll); return; } if(st.enabled) { loadLive(); } }, 5000);
      function loadKeys() {
        return call(base() + '/keys', {action: 'status'}).then(function(r) { state.keys = !!r.exists; renderTools(); }, function() { state.keys = false; renderTools(); });
      }

      function refresh(on) {
        nameFld.hidden = !on;
        hint.textContent = on
          ? L('Colaborativo: cada persona conserva su copia y fusionáis el trabajo con paquetes cifrados o de forma directa.',
              'Collaborative: each person keeps a copy and you merge your work with encrypted packages or directly.')
          : L('Personal: solo trabajas tú. Puedes activar el trabajo en equipo cuando quieras; no cambia nada de lo que ya tienes.',
              'Personal: only you work on it. You can turn teamwork on whenever you want; nothing you already have changes.');
      }
      var sw = modeSwitch(st.enabled, refresh);
      refresh(st.enabled);
      renderTools();
      if(st.enabled) { loadKeys(); loadLive(); }
      loadBackups();

      JQ.modal({
        title: L('Trabajo en equipo', 'Teamwork'),
        size: 'lg',
        body: h('div', {class: 'jq-team'}, [sw.el, hint, nameFld, passFld, tools]),
        buttons: [{label: L('Cerrar', 'Close')}, {label: L('Guardar modo', 'Save mode'), primary: true, onClick: function() {
          var on = sw.input.checked;
          if(on && !name.value.trim()) { name.focus(); return false; }
          if(!on && !st.enabled) { return true; }
          if(on && st.enabled && name.value.trim() === st.member) { return true; }
          if(!on) {
            JQ.confirm(L('Volver a proyecto personal', 'Back to a personal project'),
              L('Se olvida la identidad de equipo de este proyecto. Tus documentos, códigos, incidentes y memos no cambian, pero ya no se podrán fusionar automáticamente con las copias de tus compañeros.',
                'This project forgets its team identity. Your documents, codes, incidents and memos stay, but they can no longer be merged automatically with your teammates\' copies.'),
              L('Volver a personal', 'Make personal'), function() {
                return window.deleteURL(base()).then(function() {
                  JQ.toast(L('Proyecto personal', 'Personal project'), '', false);
                  return true;
                }, JQ.err(L('No se pudo cambiar', 'Could not change')));
              }, true);
            return true;
          }
          return window.postJSON(base(), {member: name.value.trim()}).then(function() {
            JQ.toast(L('Trabajo en equipo activado', 'Teamwork on'), L('Firmas como ', 'You sign as ') + name.value.trim(), false);
            return true;
          }, JQ.err(L('No se pudo activar', 'Could not turn it on')));
        }}]
      });
    }, JQ.err(L('No se pudo leer el estado', 'Could not read the state')));
  }

  // ---- who is connected: a small chip next to the theme button, refreshed while the connection is on
  var chip = null, pollTimer = null;
  function ensureChip() {
    if(chip) { return chip; }
    var anchor = document.getElementById('jq-theme');
    if(!anchor || !anchor.parentNode) { return null; }
    chip = h('button', {type: 'button', class: 'jq-team-chip', hidden: true, onclick: function() { open(); }});
    anchor.parentNode.insertBefore(chip, anchor);
    return chip;
  }
  function updateChip(lv) {
    var c = ensureChip();
    if(!c) { return; }
    if(!lv || !lv.running) { c.hidden = true; return; }
    var online = Object.keys(lv.presence || {}).filter(function(n) { return lv.presence[n].online; });
    c.hidden = false;
    c.className = 'jq-team-chip' + (online.length ? ' is-on' : '');
    c.textContent = online.length
      ? L('En línea: ', 'Online: ') + online.map(function(n) { var p = lv.presence[n]; return n + (p.doc ? ' (' + p.doc + ')' : ''); }).join(', ')
      : L('Equipo: nadie más conectado', 'Team: nobody else online');
    c.title = online.map(function(n) { var p = lv.presence[n]; return n + ' · ' + (p.action || '') + ' ' + (p.doc || ''); }).join('\n');
  }
  function poll() {
    window.getJSON(base() + '/live').then(function(lv) {
      updateChip(lv);
      if(!lv.running && pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    }, function() {});
  }
  function startPoll() {
    if(pollTimer) { return; }
    poll();
    pollTimer = setInterval(poll, 5000);
  }
  // what I am doing, reported cheaply (the server only keeps it in memory, and only while connected)
  var lastAct = '';
  function report(what) {
    var id = window.current_document, d = window.documents && window.documents[id];
    var doc = d ? d.name : '';
    var key = what + '|' + doc;
    if(key === lastAct) { return; }
    lastAct = key;
    if(!pollTimer) { return; }
    window.postJSON(base() + '/live', {action: 'activity', doc: doc, what: what}).catch(function() {});
  }
  if(typeof window.loadDocument === 'function') {
    var _ld = window.loadDocument;
    window.loadDocument = function() {
      var r = _ld.apply(this, arguments);
      setTimeout(function() { report(L('leyendo', 'reading')); }, 400);
      return r;
    };
  }
  document.addEventListener('keydown', function(ev) {
    if(ev.altKey && ev.shiftKey && (ev.key === 'J' || ev.key === 'j')) { setTimeout(function() { report(L('escribiendo en el diario', 'writing in the journal')); }, 200); }
  }, true);
  // join the session if the connection is already on (page reload)
  window.getJSON(base() + '/live').then(function(lv) { if(lv.running) { startPoll(); } updateChip(lv); }, function() {});

  JQ.team = {open: open};
})();
