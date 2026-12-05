/* Mover códigos con el dedo (versión web en tablet o móvil): mantener pulsado un código y arrastrarlo.
 * Usa el mismo planificador que el ratón: sobre otro código (fusionar), debajo (subcódigo), al vacío
 * (código principal) o sobre el texto (aplica el código al fragmento seleccionado). */
(function() {
  'use strict';
  var JQ = window.JQ = window.JQ || {};
  var list = document.getElementById('tags-list');
  if(!list || !('ontouchstart' in window)) { return; }
  var HOLD = 320, SLOP = 10;
  var timer = null, active = false, startX = 0, startY = 0, tagId = null, ghost = null, lastTarget = null, lastX = 0, lastY = 0;

  function rowOf(t) { return t && t.closest ? t.closest('li.jq-tag-row') : null; }
  function at(x, y) { if(ghost) { ghost.style.display = 'none'; } var el = document.elementFromPoint(x, y); if(ghost) { ghost.style.display = ''; } return el; }
  function stop() {
    clearTimeout(timer); timer = null;
    if(active && JQ.codeDnD) { JQ.codeDnD.cancel(); }
    active = false; tagId = null; lastTarget = null;
    if(ghost) { ghost.remove(); ghost = null; }
    document.body.classList.remove('jq-touch-dragging');
  }
  list.addEventListener('touchstart', function(e) {
    if(e.touches.length !== 1 || !JQ.codeDnD) { return; }
    var li = rowOf(e.target);
    if(!li || (e.target.closest && e.target.closest('input, button'))) { return; }
    var id = parseInt(li.getAttribute('data-tag-id'), 10);
    if(isNaN(id)) { return; }
    var t = e.touches[0]; startX = t.clientX; startY = t.clientY;
    clearTimeout(timer);
    timer = setTimeout(function() {
      active = true; tagId = id;
      JQ.codeDnD.start(id);
      ghost = document.createElement('div'); ghost.className = 'jq-touch-ghost';
      ghost.textContent = (li.querySelector('.jq-tag-name') || li).textContent.trim();
      ghost.style.left = startX + 'px'; ghost.style.top = startY + 'px';
      document.body.appendChild(ghost); document.body.classList.add('jq-touch-dragging');
      try { navigator.vibrate && navigator.vibrate(15); } catch(err) {}
    }, HOLD);
  }, {passive: true});
  document.addEventListener('touchmove', function(e) {
    var t = e.touches[0];
    if(!active) {
      if(timer && t && (Math.abs(t.clientX - startX) > SLOP || Math.abs(t.clientY - startY) > SLOP)) { clearTimeout(timer); timer = null; }
      return;
    }
    e.preventDefault();
    ghost.style.left = t.clientX + 'px'; ghost.style.top = t.clientY + 'px';
    var target = at(t.clientX, t.clientY); lastTarget = target; lastX = t.clientX; lastY = t.clientY;
    var plan = JQ.codeDnD.over(target, t.clientX, t.clientY);
    if(plan) { JQ.codeDnD.mark(null); } else { JQ.codeDnD.mark(target); }
  }, {passive: false});
  document.addEventListener('touchend', function(e) {
    if(!active) { clearTimeout(timer); timer = null; return; }
    var t = e.changedTouches && e.changedTouches[0];
    var x = t ? t.clientX : lastX, y = t ? t.clientY : lastY;
    var target = (t && at(x, y)) || lastTarget;
    active = false;
    JQ.codeDnD.drop(target, x, y);
    stop();
    e.preventDefault();
  }, {passive: false});
  document.addEventListener('touchcancel', stop);
  list.addEventListener('dragstart', stop);          /* si el navegador inició el arrastre nativo, manda él */
  list.addEventListener('contextmenu', function(e) { if(active || timer) { e.preventDefault(); } });
})();
