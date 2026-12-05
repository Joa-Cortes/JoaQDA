const assert = require('assert');
const P = require('../../src/joaqda/ui/static/js/joaqda-parsers.js');

let t = P.transcriptToHtml("Entrevistadora: ¿Cómo llegó al parque? #00:00:05-1#\nJoaquín: Llegué en 2015.\nEntrevistadora: ¿Y después?\nJoaquín: [00:01:10] Me quedé.\nNota: esto no es un hablante");
assert.deepStrictEqual(t.speakers.sort(), ['Entrevistadora', 'Joaquín']);
assert(t.html.includes('<strong>Entrevistadora:</strong>'));
assert(t.html.includes('<u>[00:00:05]</u>'), t.html);
assert(t.html.includes('<u>[00:01:10]</u>'));
assert(t.html.includes('<p>Nota: esto no es un hablante</p>'), t.html);
t = P.transcriptToHtml("[00:00:03] Ana: hola\n[00:00:09] Ana: otra vez\n[00:00:12] Luis: bien");
assert(t.html.includes('<strong>Ana:</strong> <u>[00:00:03]</u> hola'), t.html);
const srt = "1\n00:00:01,000 --> 00:00:03,000\nAna: Hola <b>mundo</b>\n\n2\n00:00:04,000 --> 00:00:06,500\nAna: Segunda línea\n\n3\n00:01:00,000 --> 00:01:02,000\nLuis: Adiós";
t = P.transcriptToHtml(srt);
assert(t.html.includes('<u>[00:00:01]</u> Hola mundo'), t.html);
assert.strictEqual(t.paragraphs, 3);
t = P.transcriptToHtml("WEBVTT\n\n00:01.000 --> 00:03.000\n<v Rosa>Buenas</v>\n\n00:04.000 --> 00:05.000\n<v Rosa>Tardes</v>");
assert.deepStrictEqual(t.speakers, ['Rosa']);
assert(t.html.includes('<u>[00:00:01]</u>') || t.html.includes('[00:01'), t.html);
assert(P.transcriptToHtml("<script>x</script>").html.includes('&lt;script&gt;'));

const ris = "TY  - JOUR\nTI  - Habitar la calle\nAU  - Pérez, Ana\nAU  - Gómez, Luis\nPY  - 2019/05/01\nJO  - Revista X\nVL  - 4\nSP  - 10\nEP  - 25\nAB  - Resumen largo\n  continúa aquí\nKW  - calle\nKW  - habitanza\nDO  - 10.1/abc\nER  - \n\nTY  - BOOK\nT1  - Libro dos\nA1  - Solo, Han\nY1  - 2001\nER  - ";
let r = P.parseRIS(ris);
assert.strictEqual(r.length, 2);
assert.strictEqual(r[0].title, 'Habitar la calle');
assert.deepStrictEqual(r[0].authors, ['Pérez, Ana', 'Gómez, Luis']);
assert.strictEqual(r[0].year, '2019');
assert.strictEqual(r[0].pages, '10–25');
assert.strictEqual(r[0].abstract, 'Resumen largo continúa aquí');
assert.deepStrictEqual(r[0].keywords, ['calle', 'habitanza']);
assert.strictEqual(r[1].title, 'Libro dos');

const bib = `@article{perez2019,
  author = {P{\\'e}rez, Ana and G{\\'o}mez, Luis},
  title = {Habitar la {calle}: una revisión},
  journal = "Revista X",
  year = 2019,
  pages = {10--25},
  keywords = {calle; habitanza},
  abstract = {Un resumen {con llaves} anidadas.}
}
@comment{ignorar}
@book{libro, title={Libro dos}, author={Solo, Han}, year={2001}}`;
r = P.parseBibTeX(bib);
assert.strictEqual(r.length, 2, JSON.stringify(r));
assert.strictEqual(r[0].title, 'Habitar la calle: una revisión');
assert.deepStrictEqual(r[0].authors, ['Ana Pérez', 'Luis Gómez']);
assert.strictEqual(r[0].year, '2019');
assert.strictEqual(r[0].pages, '10–25');
assert.strictEqual(r[0].abstract, 'Un resumen con llaves anidadas.');
assert.strictEqual(r[1].authors[0], 'Han Solo');
assert(P.refToHtml(r[0]).includes('<h2>Habitar la calle: una revisión</h2>'));
assert(P.refName(r[0]).startsWith('Pérez y') || P.refName(r[0]).includes('2019'), P.refName(r[0]));

r = P.csvRowsToRefs([['Item Type', 'Publication Year', 'Author', 'Title', 'Abstract Note', 'Manual Tags'],
  ['journalArticle', '2020', 'Ruiz, Ana; Vega, Eva', 'Titulo uno', 'abs', 'a; b'], ['', '', '', '', '', '']]);
assert.strictEqual(r.length, 1);
assert.deepStrictEqual(r[0].authors, ['Ruiz, Ana', 'Vega, Eva']);
assert.deepStrictEqual(r[0].keywords, ['a', 'b']);

let s = P.splitStructured("Intro suelta\n\n# Entrevista 1\nHola\n\nmundo\n## Entrevista 2\nAdiós", 'hash');
assert.deepStrictEqual(s.map(x => x.title), ['Inicio', 'Entrevista 1', 'Entrevista 2']);
assert.strictEqual(s[1].text, 'Hola\n\nmundo');
s = P.splitStructured("ACTA UNO\ntexto\nACTA DOS\notro", 'caps');
assert.deepStrictEqual(s.map(x => x.title), ['ACTA UNO', 'ACTA DOS']);
s = P.splitStructured("== A ==\nx\n== B ==\ny", 'custom', '^==\\s*(.+?)\\s*==$');
assert.deepStrictEqual(s.map(x => x.title), ['A', 'B']);
assert.throws(() => P.splitStructured('x', 'custom', '('));
assert(P.sectionToHtml(s[0]).startsWith('<h2>A</h2><p>x</p>'));

const rows = [['ID', 'Edad', '¿Qué opina?', 'Comentario'], ['a1', '30', 'Bien <b>', ''], ['a2', '41', 'Mal', 'Algo\nmás'], ['', '', '', '']];
let d = P.surveyToDocs(rows, {idCol: 0, textCols: [2, 3], mode: 'respondent'});
assert.strictEqual(d.length, 2);
assert.strictEqual(d[0].name, 'a1');
assert.strictEqual(d[0].description, 'Edad = 30');
assert(d[0].html.includes('Bien &lt;b&gt;'));
assert(!d[0].html.includes('Comentario'));
assert(d[1].html.includes('Algo<br>más'));
d = P.surveyToDocs(rows, {idCol: 0, textCols: [2], mode: 'question'});
assert.strictEqual(d.length, 1);
assert(d[0].html.includes('<strong>a2:</strong> Mal'));
d = P.surveyToDocs(rows, {idCol: -1, textCols: [2], mode: 'respondent'});
assert.strictEqual(d[0].name, 'Encuestado 1');
assert(P.tableToHtml([['a', 'b<'], ['1', '2']], true).includes('<th>b&lt;</th>'));
d = P.rowsToDocs(rows, 0, [2, 3]);
assert.strictEqual(d.length, 2);
assert(d[1].html.includes('<strong>Comentario:</strong> Algo<br>más'));
assert.strictEqual(P.columnLetter(0), 'A'); assert.strictEqual(P.columnLetter(27), 'AB');

let items = P.parseJSONItems(JSON.stringify({data: [{id: '1', text: 'Hola #mundo', created_at: '2024-01-02', author: 'ana', like_count: 3}]}));
let soc = P.normalizeSocial(items);
assert.strictEqual(soc[0].user, 'ana');
assert(P.socialToHtml(soc).includes('@ana'));
assert(P.socialToHtml(soc).includes('3 me gusta'));
items = P.parseJSONItems('{"full_text":"uno","user":{"screen_name":"x"}}\n{"full_text":"dos","user":{"screen_name":"y"}}');
soc = P.normalizeSocial(items);
assert.strictEqual(soc.length, 2); assert.strictEqual(soc[1].user, 'y');
soc = P.normalizeSocial(P.rowsToObjects([['Author', 'Comment', 'Published'], ['Eva', 'Genial', '2023'], ['', '', '']]));
assert.strictEqual(soc.length, 1); assert.strictEqual(soc[0].user, 'Eva');
assert.throws(() => P.parseJSONItems('{no json'));
assert.strictEqual(P.clock(83), '00:01:23');
console.log('parsers: all tests passed');
