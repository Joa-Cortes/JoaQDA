const assert = require('assert');
const J = require('../../src/joaqda/ui/static/js/joaqda-journal-lib.js');

/* ── Markdown: bloques e inline ── */
let h = J.renderMarkdown('# Título\n\nUna **idea** con *énfasis* y `código`.\nSegunda línea.\n\n- uno\n- dos\n\n1. a\n2. b\n\n> cita\n> — fuente\n\n---');
assert(h.includes('<h2>Título</h2>'), h);
assert(h.includes('<strong>idea</strong>') && h.includes('<em>énfasis</em>') && h.includes('<code>código</code>'), h);
assert(h.includes('Una <strong>idea</strong> con <em>énfasis</em> y <code>código</code>.<br>Segunda línea.'), h);
assert(h.includes('<ul><li>uno</li><li>dos</li></ul>') && h.includes('<ol><li>a</li><li>b</li></ol>'), h);
assert(h.includes('<blockquote>cita<br>— fuente</blockquote>') && h.includes('<hr>'), h);

/* ── Seguridad: todo se escapa ── */
h = J.renderMarkdown('<script>alert(1)</script> <img src=x onerror=alert(1)> [[doc:1|<b>x</b>]]');
assert(!/<script|<img|<b>/.test(h), h);
h = J.renderMarkdown('[[doc:1|"><img src=x onerror=1>]]');
assert(!/<img/.test(h) && !/onerror="/.test(h), h);
h = J.renderMarkdown('\u00000\u0000 y \u0000999\u0000');
assert(!h.includes('undefined') && !h.includes('\u0000'), h);
h = J.renderMarkdown('mira http://a.com/x?y=1&z=2 ya');
assert(h.includes('href="http://a.com/x?y=1&amp;z=2"') && h.includes('rel="noopener noreferrer"'), h);
h = J.renderMarkdown('javascript:alert(1) [x](javascript:alert(1))');
assert(!h.includes('href="javascript'), h);

/* ── Referencias a documentos/códigos ── */
assert.strictEqual(J.refToken('doc', 7, 'Entrevista [1] | A'), '[[doc:7|Entrevista 1 A]]');
assert.deepStrictEqual(J.parseRefs('x [[doc:7|E1]] y [[code:3|a.b]] [[foo:1|no]]'), [
  {kind: 'doc', id: 7, alias: 'E1'}, {kind: 'code', id: 3, alias: 'a.b'}]);
h = J.renderMarkdown('ver [[doc:7|E1]]', (k, id, a) => ({label: 'Entrevista 1 (nuevo nombre)', missing: false}));
assert(h.includes('data-kind="doc" data-id="7"') && h.includes('Entrevista 1 (nuevo nombre)'), h);
h = J.renderMarkdown('ver [[code:3|vieja]]', () => ({label: 'vieja', missing: true}));
assert(h.includes('is-missing'), h);
assert.strictEqual(J.stripRefs('a [[doc:7|E1]] b', () => ({label: 'Nuevo'})), 'a «Nuevo» b');

/* ── Tareas ── */
h = J.renderMarkdown('- [ ] llamar\n- [x] enviar');
assert(h.includes('data-line="0"') && h.includes('data-line="1" checked') && h.includes('is-done'), h);
assert.strictEqual(J.toggleTask('- [ ] a\n- [x] b', 0), '- [x] a\n- [x] b');
assert.strictEqual(J.toggleTask('- [ ] a\n- [x] b', 1), '- [ ] a\n- [ ] b');
assert.strictEqual(J.toggleTask('texto', 0), 'texto');
assert.strictEqual(J.toggleTask('texto', 9), 'texto');

/* ── Texto de apoyo ── */
assert.strictEqual(J.plain('# Hola **mundo** [[doc:1|E1]]'), 'Hola mundo «E1»');
assert.strictEqual(J.titleOf({title: ' Mi título ', text: 'x'}), 'Mi título');
assert.strictEqual(J.titleOf({title: '', text: '\n\n## Primera línea larga\notra'}), 'Primera línea larga');
assert.strictEqual(J.titleOf({title: '', text: ''}), '');
assert(J.snippet('palabra '.repeat(40), 30).length <= 30);
assert.strictEqual(J.wordCount('uno dos  tres\ncuatro'), 4);
assert.strictEqual(J.wordCount(''), 0);

/* ── Búsqueda sin tildes ni mayúsculas ── */
const e = {id: 1, title: 'Reflexión sobre CONFIANza', text: 'El barrio y la solidaridad'};
assert(J.matches(e, 'reflexion'));
assert(J.matches(e, 'confianza SOLIDARIDAD'));
assert(!J.matches(e, 'pandemia'));
assert(J.matches(e, ''));

/* ── Agrupación: fijadas primero y por mes ── */
const E = [
  {id: 1, date: '2026-10-05T10:00:00', pinned: false, text: 'a'},
  {id: 2, date: '2026-12-01T09:00:00', pinned: false, text: 'b'},
  {id: 3, date: '2026-11-20T09:00:00', pinned: true,  text: 'c'},
  {id: 4, date: '2026-12-15T09:00:00', pinned: false, text: 'd'},
];
const g = J.group(E, 'es', {pinned: 'Fijadas'});
assert.deepStrictEqual(g.map(x => x.key), ['pinned', '2026-12', '2026-10']);
assert.deepStrictEqual(g[1].items.map(x => x.id), [4, 2]);
assert.strictEqual(g[0].label, 'Fijadas');
assert.strictEqual(g[1].label.toLowerCase(), 'diciembre de 2026');

/* ── Fechas para el input local ── */
const iso = J.fromLocalInput('2026-12-01T20:24');
assert.strictEqual(J.toLocalInput(iso), '2026-12-01T20:24');
assert.strictEqual(J.fromLocalInput('basura'), null);

/* ── Citas ── */
const q = J.quoteBlock('  No teníamos\nformación  ', 2, 'Entrevista 1');
assert.strictEqual(q, '> «No teníamos formación»\n> — [[doc:2|Entrevista 1]]\n\n');

/* ── Exportación ── */
const md = J.toMarkdown(E.map(x => Object.assign({user: 'ana', kind: 'decision', title: 't' + x.id}, x)), {resolve: () => null});
assert(md.startsWith('# Diario de investigación'));
assert(md.indexOf('t1') < md.indexOf('t3') && md.indexOf('t3') < md.indexOf('t2'), md);   /* cronológico ascendente */
assert(md.includes('*Decisión metodológica · ana*'), md);
const html = J.toHtml([{id: 1, date: '2026-12-01T09:00:00', title: '<b>x</b>', text: 'hola [[doc:1|E1]]\n\n- [x] ok', kind: 'todo', user: 'u'}], {title: 'P & Q'});
assert(html.startsWith('<!DOCTYPE html>') && html.includes('<title>P &amp; Q</title>'));
assert(!html.includes('<b>x</b>') && html.includes('&lt;b&gt;x&lt;/b&gt;'));
assert(html.includes('<span class="ref">E1</span>') && html.includes('☑'), html);

console.log('test_journal.js OK');
