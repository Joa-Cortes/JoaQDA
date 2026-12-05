/* Diálogo "Nuevo código" (con la configuración propia de JoaQDA). */
(function() {
  'use strict';
  var JQ = window.JQ, L = JQ.L, h = JQ.h;
  var PAL = ['#345284', '#955545', '#6C4C02', '#097689', '#8A235E', '#049675', '#597417', '#916CB9'];
  var DEF_KEY = 'jq-newcode-default-' + project_id;
  var MEMO_KEY = 'jq-newcode-memo-open';

  function findByPath(p) {
    var k, t;
    for(k in tags) { t = tags[k]; if(t && t.path === p) { return t; } }
    return null;
  }
  function parentOf(path) {
    var i = path.lastIndexOf('.');
    return i > 0 ? findByPath(path.substring(0, i)) : null;
  }
  function validHex(c) { return /^#[0-9a-fA-F]{6}$/.test(c); }

  function open(prefill) {
    var color = JQ.store(DEF_KEY) || PAL[Math.floor(Math.random() * PAL.length)];
    var name = JQ.input('text', prefill || '', {placeholder: L('Nombre o ruta (Tema.Subtema)', 'Name or path (Theme.Subtheme)'), autocomplete: 'off'});
    var memo = h('textarea', {class: 'form-control', rows: '4', placeholder: L('Qué significa este código…', 'What this code means…')});
    var asDefault = h('input', {type: 'checkbox', id: 'jq-nc-def'});
    var inherit = h('input', {type: 'checkbox', id: 'jq-nc-inh'});
    var picker = h('input', {type: 'color', class: 'jq-nc-picker', value: validHex(color) ? color : PAL[0], 'aria-label': L('Color personalizado', 'Custom colour')});
    var sw = h('div', {class: 'jq-nc-swatches'});
    var memoBox = h('div', {class: 'jq-nc-memo', hidden: true}, [memo]);
    var memoBtn = h('button', {type: 'button', class: 'jq-nc-memo-btn', 'aria-expanded': 'false'});
    var dlg;

    function paint() {
      sw.innerHTML = '';
      PAL.forEach(function(c) {
        sw.appendChild(h('button', {type: 'button', class: 'jq-nc-sw' + (c.toLowerCase() === color.toLowerCase() ? ' is-on' : ''),
          style: 'background:' + c, 'aria-label': c, 'aria-pressed': c.toLowerCase() === color.toLowerCase() ? 'true' : 'false',
          onclick: function() { color = c; inherit.checked = false; picker.value = c; paint(); }}));
      });
      picker.classList.toggle('is-on', PAL.map(function(x) { return x.toLowerCase(); }).indexOf(color.toLowerCase()) < 0);
    }
    function parentState() {
      var p = parentOf(name.value.trim());
      inherit.disabled = !p;
      inherit.parentNode.classList.toggle('is-disabled', !p);
      if(!p) { inherit.checked = false; }
      else if(inherit.checked) { color = window.jqTagColor(p); picker.value = color; paint(); }
    }
    function memoToggle(open) {
      memoBox.hidden = !open;
      memoBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      memoBtn.innerHTML = '<i class="fas fa-chevron-' + (open ? 'down' : 'right') + '"></i> ' + L('Memo de código', 'Code memo');
      JQ.store(MEMO_KEY, open ? '1' : '0');
      if(open) { memo.focus(); }
    }
    memoBtn.addEventListener('click', function() { memoToggle(memoBox.hidden); });
    picker.addEventListener('input', function() { color = picker.value; inherit.checked = false; paint(); });
    name.addEventListener('input', parentState);
    inherit.addEventListener('change', parentState);

    function create(keep) {
      var path = name.value.trim().replace(/\s*\.\s*/g, '.').replace(/^\.+|\.+$/g, '');
      if(!path) { name.classList.add('is-invalid'); name.focus(); return false; }
      name.classList.remove('is-invalid');
      var exist = findByPath(path);
      if(exist) { JQ.toast(L('Ya existe un código con ese nombre', 'A code with that name already exists'), exist.path, true); name.focus(); return false; }
      var p = inherit.checked ? parentOf(path) : null;
      var chosen = p ? window.jqTagColor(p) : color;
      if(asDefault.checked) { JQ.store(DEF_KEY, chosen); }
      return postJSON('/api/project/' + project_id + '/tag/new', {path: path, description: memo.value}).then(function(reply) {
        window.jqColorOverrides[reply.id] = chosen;
        JQ.store(window.jqColorKey, JSON.stringify(window.jqColorOverrides));
        window.last_added_tag = reply.id;
        var cb = document.getElementById('highlight-add-tags-' + reply.id);
        if(cb) { cb.checked = true; }
        if(window.updateTagsList) { window.updateTagsList(); }
        JQ.toast(L('Código creado', 'Code created'), path);
        if(keep) {
          name.value = ''; memo.value = ''; parentState(); name.focus();
          return false;
        }
      }).catch(function(e) { JQ.err(L('No se pudo crear el código', 'Could not create the code'))(e); return false; });
    }

    dlg = JQ.modal({
      title: L('Nuevo código', 'New code'),
      cls: 'jq-newcode',
      body: h('form', {class: 'jq-nc', onsubmit: function(e) { e.preventDefault(); }}, [
        JQ.field(L('Código', 'Code'), name),
        h('div', {class: 'form-group'}, [
          h('label', {text: L('Color', 'Colour')}),
          h('div', {class: 'jq-nc-colors'}, [sw, picker])
        ]),
        h('label', {class: 'jq-nc-check', for: 'jq-nc-def'}, [asDefault, h('span', {text: L('Usar como color predeterminado para nuevos códigos', 'Use as default colour for new codes')})]),
        h('label', {class: 'jq-nc-check', for: 'jq-nc-inh'}, [inherit, h('span', {text: L('Usar el color del código superior', 'Use the parent code’s colour')})]),
        memoBtn, memoBox
      ]),
      buttons: [
        {label: 'OK', primary: true, onClick: function() { var r = create(false); return r === false ? false : r; }},
        {label: L('Otro código', 'Another code'), onClick: function() { var r = create(true); return r === false ? false : r; }},
        {label: L('Cancelar', 'Cancel')}
      ]
    });
    dlg.el.classList.add('jq-newcode');
    name.addEventListener('keydown', function(e) { if(e.key === 'Enter') { e.preventDefault(); dlg.footer.querySelector('.btn-primary').click(); } });
    paint(); parentState(); memoToggle(JQ.store(MEMO_KEY) === '1');
    if(!memoBox.hidden) { name.focus(); }
    $(dlg.el).on('shown.bs.modal', function() { name.focus(); name.setSelectionRange(name.value.length, name.value.length); });
    return dlg;
  }

  window.createTag = function(prefill) { return open(typeof prefill === 'string' ? prefill : ''); };
  JQ.newCode = open;
})();
