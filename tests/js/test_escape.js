const assert = require('assert');
const P = require('../../src/joaqda/ui/static/js/joaqda-parsers.js');

const PAYLOADS = [
  '<script>alert(1)</script>',
  '"><img src=x onerror=alert(1)>',
  "'><svg onload=alert(1)>",
  '<a href="javascript:alert(1)">x</a>',
  '</p><iframe src=//evil.example></iframe>',
  '&lt;b&gt; ya escapado &amp; sin escapar <b>',
];

const OWN = /<\/?(?:h[1-6]|p|strong|em|u|b|i|br|table|thead|tbody|tr|th|td|blockquote|ul|ol|li)\s*\/?>/g;
function check(label, html) {
  const rest = String(html).replace(OWN, '');
  assert(!/[<>]/.test(rest), label + ' deja HTML sin escapar: ' + rest.slice(0, 200));
  assert(!/\son\w+\s*=/i.test(rest.replace(/&[a-z#0-9]+;/g, '')) || !/[<>]/.test(rest), label);
}

PAYLOADS.forEach(function(p, i) {
  const tag = 'payload ' + i;
  check(tag + ' transcript', P.transcriptToHtml('Ana: ' + p + '\n' + p).html);
  check(tag + ' párrafos', P.paragraphsHtml(p + '\n\n' + p));
  check(tag + ' sección', P.sectionToHtml({title: p, text: p}));
  check(tag + ' social', P.socialToHtml([{user: p, date: p, likes: 3, text: p}]));
  const ref = P.parseRIS('TY  - JOUR\nTI  - ' + p + '\nAU  - ' + p + '\nPY  - ' + p + '\nJO  - ' + p + '\nAB  - ' + p + '\nKW  - ' + p + '\nDO  - ' + p + '\nER  - ');
  ref.forEach(function(r) { check(tag + ' ref', P.refToHtml(r)); check(tag + ' refName', P.esc(P.refName(r))); });
  check(tag + ' tabla', P.tableToHtml([[p, p], [p, p]], true));
});

assert.strictEqual(P.esc('"\'<>&'), '&quot;&#039;&lt;&gt;&amp;');
assert.strictEqual(P.esc(null), '');
console.log('escape: all tests passed');
