/* Glosario de teoría fundamentada: nombres de pestañas y paneles (los textos del HTML vienen del catálogo de Taguette). */
(function() {
  'use strict';
  var JQ = window.JQ || {};
  var es = (document.documentElement.lang || 'es').slice(0, 2) === 'es';
  function L(a, b) { return es ? a : b; }
  function set(id, txt) { var e = document.getElementById(id); if(e) { e.textContent = txt; } }
  set('tags-tab', L('Codificación', 'Coding'));
  set('variables-tab', L('Atributos', 'Attributes'));
  set('analysis-tab', L('Análisis', 'Analysis'));
  set('dock-title-documents', L('Datos', 'Data'));
  set('dock-title-tags', L('Códigos', 'Codes'));
  set('dock-title-memos', L('Memos', 'Memos'));
  [['dock-title-documents', 'Datos', 'Data'], ['dock-title-tags', 'Códigos', 'Codes']].forEach(function(x) {
    var e = document.getElementById(x[0]); if(e) { e.parentNode.setAttribute('aria-label', L(x[1], x[2])); }
  });
  var tgl = function(id, es1, en1) { var b = document.querySelector('[data-dock-toggle="' + id + '"]'); if(b) { b.title = L(es1, en1); } };
  tgl('documents', 'Datos: entrevistas, notas de campo y otras fuentes', 'Data: interviews, field notes and other sources');
  tgl('tags', 'Códigos y categorías', 'Codes and categories');
  tgl('memos', 'Memos analíticos', 'Analytic memos');
  JQ.glossary = {
    document: L('dato', 'data source'), documents: L('datos', 'data sources'), code: L('código', 'code'),
    segment: L('incidente', 'incident'), set_docs: L('muestra teórica', 'theoretical sample'), set_codes: L('familia de códigos', 'code family')
  };
})();
