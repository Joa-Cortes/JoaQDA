(function() {
  'use strict';
  if(!window.JQ || !window.JQ.ES) { return; }
  var names = {'home-tab': 'Inicio', 'import-tab': 'Importar', 'tags-tab': 'Codificación', 'memos-tab': 'Memos', 'project-tab': 'Proyecto'};
  Object.keys(names).forEach(function(id) { var el = document.getElementById(id); if(el) { el.textContent = names[id]; } });
})();
