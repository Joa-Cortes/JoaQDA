(function(root) {
  'use strict';

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  function normalizeNewlines(text) {
    return String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function clock(seconds) {
    seconds = Math.max(0, Math.round(seconds));
    return pad(Math.floor(seconds / 3600)) + ':' +
      pad(Math.floor(seconds / 60) % 60) + ':' + pad(seconds % 60);
  }

  var TS_INLINE = [
    /#(\d{1,2}:\d{2}:\d{2})(?:[-.,]\d+)?#/g,
    /\[(\d{1,2}:\d{2}(?::\d{2})?)(?:[.,]\d+)?\]/g,
    /\((\d{1,2}:\d{2}(?::\d{2})?)(?:[.,]\d+)?\)/g
  ];

  function stampInline(line) {
    TS_INLINE.forEach(function(re) {
      line = line.replace(re, function(m, t) { return '\u0001' + t + '\u0002'; });
    });
    return line;
  }

  function renderStamps(escaped) {
    return escaped.replace(/\u0001([^\u0002]*)\u0002/g, '<u>[$1]</u>');
  }

  var SPEAKER_RE = /^\s*([A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9_][^:\n]{0,40}?)\s*:\s+(\S.*)$/;

  function parseCues(text) {

    var blocks = text.split(/\n\s*\n/), cues = [];
    blocks.forEach(function(block) {
      var lines = block.split('\n').filter(function(l) { return l.trim() !== ''; });
      var i = 0;
      while(i < lines.length && lines[i].indexOf('-->') === -1) { i++; }
      if(i >= lines.length) { return; }
      var m = lines[i].match(/(\d{1,2}):(\d{2}):(\d{2})|(\d{2}):(\d{2})[.,]\d+/);
      var start = '';
      if(m) {
        start = m[1] !== undefined
          ? pad(+m[1]) + ':' + m[2] + ':' + m[3]
          : '00:' + m[4] + ':' + m[5];
      }
      var body = lines.slice(i + 1).join(' ').replace(/<[^>]+>/g, function(tag) {
        return tag.indexOf('<v ') === 0 ? tag : '';
      });
      var voice = body.match(/^<v\s+([^>]+)>\s*(.*)$/);
      var speaker = null;
      if(voice) { speaker = voice[1]; body = voice[2].replace(/<[^>]+>/g, ''); }
      cues.push({time: start, speaker: speaker, text: body.trim()});
    });
    return cues;
  }

  function transcriptToHtml(text) {
    text = normalizeNewlines(text);
    var items = [];
    if(/\d{1,2}:\d{2}[:.]\d{2}[.,]?\d*\s*-->\s*\d/.test(text) || /^WEBVTT/.test(text)) {
      items = parseCues(text);

      items.forEach(function(it) {
        if(!it.speaker) {
          var m = it.text.match(SPEAKER_RE);
          if(m) { it.speaker = m[1]; it.text = m[2]; }
        }
      });
    } else {
      text.split('\n').forEach(function(line) {
        if(line.trim() === '') { return; }
        var stamped = stampInline(line);

        var lead = '', rest = stamped, lm = stamped.match(/^\s*(\u0001[^\u0002]*\u0002\s*)(.*)$/);
        if(lm) { lead = lm[1]; rest = lm[2]; }
        var m = rest.match(SPEAKER_RE);
        items.push({time: null, speaker: m ? m[1] : null, text: lead + (m ? m[2] : rest), raw: lead + rest});
      });
    }

    var counts = {};
    items.forEach(function(it) { if(it.speaker) { counts[it.speaker] = (counts[it.speaker] || 0) + 1; } });
    var speakers = Object.keys(counts).filter(function(s) { return counts[s] >= 2; });
    speakers.sort(function(a, b) { return counts[b] - counts[a] || (a < b ? -1 : 1); });

    var html = items.map(function(it) {
      var isSpeaker = it.speaker && counts[it.speaker] >= 2;
      var body = isSpeaker ? it.text : (it.raw !== undefined ? it.raw : it.text);
      var out = '<p>';
      if(isSpeaker) { out += '<strong>' + esc(it.speaker) + ':</strong> '; }
      if(it.time) { out += '<u>[' + esc(it.time) + ']</u> '; }
      out += renderStamps(esc(body));
      return out + '</p>';
    }).join('');
    return {html: html, speakers: speakers, paragraphs: items.length};
  }

  function parseRIS(text) {
    text = normalizeNewlines(text);
    var refs = [], cur = null, lastTag = null;
    text.split('\n').forEach(function(line) {
      var m = line.match(/^([A-Z][A-Z0-9])\s{2}-\s?(.*)$/);
      if(!m) {
        if(cur && lastTag && line.trim()) { cur._append(lastTag, line.trim()); }
        return;
      }
      var tag = m[1], val = m[2].trim();
      if(tag === 'TY') {
        cur = newRef();
        cur.type = val;
        lastTag = null;
        return;
      }
      if(tag === 'ER') {
        if(cur) { refs.push(cur.done()); }
        cur = null; lastTag = null;
        return;
      }
      if(!cur) { cur = newRef(); }
      lastTag = tag;
      cur._set(tag, val);
    });
    if(cur && (cur.title || cur.authors.length)) { refs.push(cur.done()); }
    return refs;
  }

  function newRef() {
    var r = {type: '', title: '', authors: [], year: '', journal: '', abstract: '',
             keywords: [], doi: '', url: '', volume: '', issue: '', pages: '',
             publisher: '', extra: ''};
    var risMap = {TI: 'title', T1: 'title', JO: 'journal', JF: 'journal', T2: 'journal',
                  JA: 'journal', AB: 'abstract', N2: 'abstract', DO: 'doi', UR: 'url',
                  VL: 'volume', IS: 'issue', SP: 'pages', PB: 'publisher', N1: 'extra'};
    r._set = function(tag, val) {
      if(tag === 'AU' || tag === 'A1' || tag === 'A2') { if(val) { r.authors.push(val); } }
      else if(tag === 'KW') { if(val) { r.keywords.push(val); } }
      else if(tag === 'PY' || tag === 'Y1' || tag === 'DA') {
        var y = val.match(/\d{4}/); if(y && !r.year) { r.year = y[0]; }
      }
      else if(tag === 'EP') { r.pages = r.pages ? r.pages + '–' + val : val; }
      else if(risMap[tag]) {
        if(tag === 'T2' && r.journal) { return; }
        r[risMap[tag]] = r[risMap[tag]] ? r[risMap[tag]] + ' ' + val : val;
      }
    };
    r._append = function(tag, val) {
      var k = risMap[tag];
      if(k && typeof r[k] === 'string') { r[k] += ' ' + val; }
    };
    r.done = function() { delete r._set; delete r._append; delete r.done; return r; };
    return r;
  }

  var LATEX_ACCENTS = {
    "'": {a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú', y: 'ý', c: 'ć', n: 'ń', s: 'ś', z: 'ź'},
    '`': {a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù', A: 'À', E: 'È', I: 'Ì', O: 'Ò', U: 'Ù'},
    '"': {a: 'ä', e: 'ë', i: 'ï', o: 'ö', u: 'ü', A: 'Ä', E: 'Ë', I: 'Ï', O: 'Ö', U: 'Ü'},
    '~': {n: 'ñ', N: 'Ñ', a: 'ã', o: 'õ', A: 'Ã', O: 'Õ'},
    '^': {a: 'â', e: 'ê', i: 'î', o: 'ô', u: 'û', A: 'Â', E: 'Ê', I: 'Î', O: 'Ô', U: 'Û'}
  };

  function stripLatex(s) {
    s = s.replace(/\\([`'^"~])\s*\{?\\?(\w)\}?/g, function(m, accent, letter) {
      return (LATEX_ACCENTS[accent] && LATEX_ACCENTS[accent][letter]) || letter;
    });
    return s.replace(/\\[`'^"~=.]\{?(\w)\}?/g, '$1')
      .replace(/\\&/g, '&').replace(/\\_/g, '_').replace(/[{}]/g, '')
      .replace(/\s+/g, ' ').trim();
  }

  function parseBibTeX(text) {
    text = normalizeNewlines(text);
    var refs = [], i = 0, n = text.length;
    while(i < n) {
      var at = text.indexOf('@', i);
      if(at === -1) { break; }
      var open = text.slice(at).match(/^@(\w+)\s*([{(])/);
      if(!open) { i = at + 1; continue; }
      var type = open[1].toLowerCase();
      var pos = at + open[0].length, depth = 1, start = pos;
      var closeCh = open[2] === '{' ? '}' : ')';
      while(pos < n && depth > 0) {
        var c = text[pos];
        if(c === '{') { depth++; } else if(c === '}') { depth--; }
        if(depth === 0) { break; }
        pos++;
      }
      var body = text.slice(start, pos);
      i = pos + 1;
      if(type === 'comment' || type === 'string' || type === 'preamble') { continue; }
      var fields = parseBibFields(body);
      var r = newRef();
      r.type = type;
      r.title = stripLatex(fields.title || '');
      r.authors = (fields.author ? stripLatex(fields.author).split(/\s+and\s+/i) : [])
        .map(function(a) {
          var p = a.split(',');
          return p.length === 2 ? p[1].trim() + ' ' + p[0].trim() : a.trim();
        }).filter(Boolean);
      r.year = (fields.year || (fields.date || '').slice(0, 4) || '').trim();
      r.journal = stripLatex(fields.journal || fields.journaltitle || fields.booktitle || '');
      r.abstract = stripLatex(fields.abstract || '');
      r.keywords = (fields.keywords || fields.keyword || '').split(/[;,]/)
        .map(function(k) { return stripLatex(k); }).filter(Boolean);
      r.doi = (fields.doi || '').trim();
      r.url = (fields.url || '').trim();
      r.volume = (fields.volume || '').trim();
      r.issue = (fields.number || fields.issue || '').trim();
      r.pages = (fields.pages || '').replace(/--/g, '–').trim();
      r.publisher = stripLatex(fields.publisher || '');
      if(r.title || r.authors.length) { refs.push(r.done()); }
    }
    return refs;
  }

  function parseBibFields(body) {
    var fields = {};
    var comma = body.indexOf(',');
    var rest = comma === -1 ? '' : body.slice(comma + 1);
    var re = /\s*([A-Za-z][\w-]*)\s*=\s*/g, m;
    while((m = re.exec(rest)) !== null) {
      var p = re.lastIndex, ch = rest[p], val = '';
      if(ch === '{') {
        var d = 1, q = p + 1;
        while(q < rest.length && d > 0) {
          if(rest[q] === '{') { d++; } else if(rest[q] === '}') { d--; }
          q++;
        }
        val = rest.slice(p + 1, q - 1);
        re.lastIndex = q;
      } else if(ch === '"') {
        var e = p + 1;
        while(e < rest.length && !(rest[e] === '"' && rest[e - 1] !== '\\')) { e++; }
        val = rest.slice(p + 1, e);
        re.lastIndex = e + 1;
      } else {
        var s = rest.slice(p).match(/^[^,\n]*/)[0];
        val = s.trim();
        re.lastIndex = p + s.length;
      }
      fields[m[1].toLowerCase()] = val;
    }
    return fields;
  }

  function rowsToObjects(rows) {
    if(!rows.length) { return []; }
    var head = rows[0].map(function(h) { return String(h).trim().toLowerCase(); });
    return rows.slice(1).filter(function(r) { return r.some(function(c) { return String(c).trim() !== ''; }); })
      .map(function(r) {
        var o = {};
        head.forEach(function(h, i) { o[h] = r[i] === undefined ? '' : r[i]; });
        return o;
      });
  }

  function pick(o, names) {
    for(var i = 0; i < names.length; i++) {
      if(o[names[i]] !== undefined && String(o[names[i]]).trim() !== '') { return String(o[names[i]]).trim(); }
    }
    return '';
  }

  function csvRowsToRefs(rows) {
    return rowsToObjects(rows).map(function(o) {
      var r = newRef();
      r.type = pick(o, ['item type', 'type']);
      r.title = pick(o, ['title', 'título', 'titulo']);
      r.authors = pick(o, ['author', 'authors', 'autor', 'autores']).split(/\s*;\s*/).filter(Boolean);
      r.year = (pick(o, ['publication year', 'year', 'año', 'ano', 'date']).match(/\d{4}/) || [''])[0];
      r.journal = pick(o, ['publication title', 'journal', 'revista', 'source title']);
      r.abstract = pick(o, ['abstract note', 'abstract', 'resumen']);
      r.keywords = (pick(o, ['manual tags', 'tags', 'keywords', 'palabras clave', 'automatic tags'])).split(/\s*;\s*/).filter(Boolean);
      r.doi = pick(o, ['doi']);
      r.url = pick(o, ['url']);
      r.volume = pick(o, ['volume', 'volumen']);
      r.issue = pick(o, ['issue', 'número', 'numero']);
      r.pages = pick(o, ['pages', 'páginas', 'paginas']);
      r.publisher = pick(o, ['publisher', 'editorial']);
      return (r.title || r.authors.length) ? r.done() : null;
    }).filter(Boolean);
  }

  function refName(r) {
    var first = r.authors.length ? r.authors[0].split(/\s+/).slice(-1)[0] : 'S.a.';
    var etal = r.authors.length > 2 ? ' et al.' : (r.authors.length === 2 ? ' y ' + r.authors[1].split(/\s+/).slice(-1)[0] : '');
    return (first + etal + (r.year ? ' (' + r.year + ')' : '') + ' ' + r.title).slice(0, 100);
  }

  function refToHtml(r) {
    var h = '<h2>' + esc(r.title || 'Sin título') + '</h2>';
    if(r.authors.length) { h += '<p><strong>Autores:</strong> ' + esc(r.authors.join('; ')) + '</p>'; }
    var src = [];
    if(r.year) { src.push(r.year); }
    if(r.journal) { src.push(r.journal); }
    if(r.volume) { src.push('vol. ' + r.volume); }
    if(r.issue) { src.push('n.º ' + r.issue); }
    if(r.pages) { src.push('pp. ' + r.pages); }
    if(r.publisher) { src.push(r.publisher); }
    if(src.length) { h += '<p><strong>Fuente:</strong> ' + esc(src.join(', ')) + '</p>'; }
    if(r.doi) { h += '<p><strong>DOI:</strong> ' + esc(r.doi) + '</p>'; }
    if(r.url) { h += '<p><strong>URL:</strong> ' + esc(r.url) + '</p>'; }
    if(r.keywords.length) { h += '<p><strong>Palabras clave:</strong> ' + esc(r.keywords.join('; ')) + '</p>'; }
    if(r.abstract) { h += '<h3>Resumen</h3><p>' + esc(r.abstract) + '</p>'; }
    if(r.extra) { h += '<h3>Notas</h3><p>' + esc(r.extra) + '</p>'; }
    return h;
  }

  function splitStructured(text, marker, customRegex) {
    text = normalizeNewlines(text);
    var re;
    if(marker === 'hash') { re = /^#{1,3}\s+(.+?)\s*#*\s*$/; }
    else if(marker === 'caps') { re = /^([A-ZÁÉÍÓÚÜÑ0-9][A-ZÁÉÍÓÚÜÑ0-9 .,:;\-–()]{3,80})$/; }
    else if(marker === 'custom') {
      try { re = new RegExp(customRegex); } catch(e) { throw new Error('Expresión regular no válida'); }
    } else { re = /^#{1,3}\s+(.+?)\s*#*\s*$/; }

    var sections = [], cur = null;
    text.split('\n').forEach(function(line) {
      var m = line.match(re);
      if(m && line.trim() !== '') {
        cur = {title: (m[1] !== undefined ? m[1] : m[0]).trim(), lines: []};
        sections.push(cur);
      } else {
        if(!cur) { cur = {title: 'Inicio', lines: []}; sections.push(cur); }
        cur.lines.push(line);
      }
    });
    return sections.map(function(s) {
      var body = s.lines.join('\n').trim();
      return {title: s.title, text: body};
    }).filter(function(s, i) { return s.text !== '' || (i > 0); });
  }

  function paragraphsHtml(text) {
    return normalizeNewlines(text).split(/\n\s*\n/).filter(function(p) { return p.trim() !== ''; })
      .map(function(p) { return '<p>' + esc(p.trim()).replace(/\n/g, '<br>') + '</p>'; }).join('');
  }

  function sectionToHtml(s) {
    return '<h2>' + esc(s.title) + '</h2>' + paragraphsHtml(s.text);
  }

  function tableToHtml(rows, header) {
    if(!rows.length) { return ''; }
    var h = '<table>';
    rows.forEach(function(r, i) {
      var tag = (header && i === 0) ? 'th' : 'td';
      h += '<tr>' + r.map(function(c) { return '<' + tag + '>' + esc(c) + '</' + tag + '>'; }).join('') + '</tr>';
    });
    return h + '</table>';
  }

  function columnLetter(i) {
    var s = '';
    for(i = i + 1; i > 0; i = Math.floor((i - 1) / 26)) { s = String.fromCharCode(65 + (i - 1) % 26) + s; }
    return s;
  }

  function surveyToDocs(rows, opts) {
    var head = rows[0].map(function(h, i) { return String(h).trim() || ('Columna ' + columnLetter(i)); });
    var body = rows.slice(1).filter(function(r) { return r.some(function(c) { return String(c).trim() !== ''; }); });
    var textCols = opts.textCols, idCol = opts.idCol;
    var varCols = head.map(function(_, i) { return i; }).filter(function(i) {
      return textCols.indexOf(i) === -1 && i !== idCol;
    });
    var docs = [];
    if(opts.mode === 'question') {
      textCols.forEach(function(c) {
        var html = '<h2>' + esc(head[c]) + '</h2>';
        var n = 0;
        body.forEach(function(r, ri) {
          var ans = String(r[c] === undefined ? '' : r[c]).trim();
          if(!ans) { return; }
          n++;
          var who = idCol !== null && idCol !== undefined && idCol >= 0 ? r[idCol] : ('Encuestado ' + (ri + 1));
          html += '<p><strong>' + esc(who) + ':</strong> ' + esc(ans) + '</p>';
        });
        docs.push({name: head[c].slice(0, 100), description: n + ' respuestas', html: html});
      });
    } else {
      body.forEach(function(r, ri) {
        var who = idCol !== null && idCol !== undefined && idCol >= 0 && String(r[idCol]).trim() !== ''
          ? String(r[idCol]).trim() : ('Encuestado ' + (ri + 1));
        var html = '<h2>' + esc(who) + '</h2>';
        textCols.forEach(function(c) {
          var ans = String(r[c] === undefined ? '' : r[c]).trim();
          if(!ans) { return; }
          html += '<h3>' + esc(head[c]) + '</h3><p>' + esc(ans).replace(/\n/g, '<br>') + '</p>';
        });
        var vars = varCols.map(function(c) {
          var v = String(r[c] === undefined ? '' : r[c]).trim();
          return v ? head[c] + ' = ' + v : '';
        }).filter(Boolean).join('; ');
        docs.push({name: who.slice(0, 100), description: vars.slice(0, 2000), html: html});
      });
    }
    return docs;
  }

  function rowsToDocs(rows, nameCol, cols) {
    var head = rows[0].map(function(h, i) { return String(h).trim() || ('Columna ' + columnLetter(i)); });
    return rows.slice(1).filter(function(r) { return r.some(function(c) { return String(c).trim() !== ''; }); })
      .map(function(r, i) {
        var name = nameCol >= 0 && String(r[nameCol]).trim() ? String(r[nameCol]).trim() : ('Fila ' + (i + 2));
        var html = '<h2>' + esc(name) + '</h2>';
        cols.forEach(function(c) {
          var v = String(r[c] === undefined ? '' : r[c]).trim();
          if(v) { html += '<p><strong>' + esc(head[c]) + ':</strong> ' + esc(v).replace(/\n/g, '<br>') + '</p>'; }
        });
        return {name: name.slice(0, 100), description: '', html: html};
      });
  }

  function parseJSONItems(text) {
    text = normalizeNewlines(text).trim();
    if(!text) { return []; }
    try {
      var data = JSON.parse(text);
      if(Array.isArray(data)) { return data; }
      if(data && Array.isArray(data.data)) { return data.data; }
      if(data && Array.isArray(data.items)) { return data.items; }
      if(data && Array.isArray(data.comments)) { return data.comments; }
      if(data && Array.isArray(data.tweets)) { return data.tweets; }
      return [data];
    } catch(e) {
      var out = [];
      text.split('\n').forEach(function(line) {
        line = line.trim();
        if(!line) { return; }
        out.push(JSON.parse(line));
      });
      return out;
    }
  }

  function flat(o, path) {
    var cur = o;
    path.split('.').forEach(function(k) { cur = (cur === null || cur === undefined) ? undefined : cur[k]; });
    return cur;
  }

  function firstOf(o, paths) {
    for(var i = 0; i < paths.length; i++) {
      var v = o[paths[i]] !== undefined ? o[paths[i]] : flat(o, paths[i]);
      if(v !== undefined && v !== null && String(v).trim() !== '') { return String(v).trim(); }
    }
    return '';
  }

  function normalizeSocial(items) {
    return items.map(function(o) {
      var user = firstOf(o, ['username', 'screen_name', 'user.screen_name', 'user.username', 'author', 'author_name', 'authordisplayname', 'user', 'usuario', 'autor']);
      return {
        user: user,
        date: firstOf(o, ['created_at', 'date', 'published', 'publishedat', 'published_at', 'time', 'fecha', 'snippet.publishedat']),
        text: firstOf(o, ['full_text', 'text', 'comment', 'textdisplay', 'content', 'body', 'tweet', 'texto', 'comentario', 'snippet.textdisplay']),
        likes: firstOf(o, ['favorite_count', 'like_count', 'likes', 'likecount', 'me gusta']),
        url: firstOf(o, ['url', 'link', 'permalink']),
        id: firstOf(o, ['id', 'id_str', 'comment_id', 'commentid'])
      };
    }).filter(function(x) { return x.text !== ''; });
  }

  function socialToHtml(items) {
    return items.map(function(it) {
      var meta = [];
      if(it.date) { meta.push(it.date); }
      if(it.likes) { meta.push(it.likes + ' me gusta'); }
      return '<p><strong>' + esc(it.user ? (it.user.charAt(0) === '@' ? it.user : '@' + it.user) : 'Anónimo') + '</strong>' +
        (meta.length ? ' <u>[' + esc(meta.join(' · ')) + ']</u>' : '') + '<br>' + esc(it.text).replace(/\n/g, '<br>') + '</p>';
    }).join('');
  }

  var api = {
    esc: esc, clock: clock,
    transcriptToHtml: transcriptToHtml,
    parseRIS: parseRIS, parseBibTeX: parseBibTeX, csvRowsToRefs: csvRowsToRefs,
    refName: refName, refToHtml: refToHtml,
    splitStructured: splitStructured, sectionToHtml: sectionToHtml, paragraphsHtml: paragraphsHtml,
    tableToHtml: tableToHtml, surveyToDocs: surveyToDocs, rowsToDocs: rowsToDocs,
    columnLetter: columnLetter, rowsToObjects: rowsToObjects,
    parseJSONItems: parseJSONItems, normalizeSocial: normalizeSocial, socialToHtml: socialToHtml
  };
  if(typeof module !== 'undefined' && module.exports) { module.exports = api; }
  root.JQParsers = api;
})(typeof window !== 'undefined' ? window : globalThis);
