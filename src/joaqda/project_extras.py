"""Schema, validation and ID remapping for the per-project "extras" document.

The extras are a JSON object stored in ``project_extras.data``. They hold the
data of the ribbon features that has no table of its own::

    {
      "v": 1,
      "favorites": [tag_id, ...],
      "aliases":   {"<tag_id>": "alias"},
      "shortcuts": {"<key>": tag_id},
      "docsets":   [{"id": 1, "name": "...", "docs": [document_id, ...]}],
      "tagsets":   [{"id": 1, "name": "...", "tags": [tag_id, ...]}],
      "memoMeta":  {"<memo_id>": {"kind": "...", "docId": n, "setId": n,
                                  "anchor": [start, end]}},
      "logbook":   [{"id": 1, "date": "ISO", "updated": "ISO", "user": "...",
                     "title": "...", "text": "markdown",
                     "kind": "" | "reflection" | "decision" | "theory"
                             | "field" | "todo",
                     "pinned": false,
                     "uid": "" or a UUID shared by every team copy}],
      "external":  [{"id": 1, "name": "...", "location": "...",
                     "kind": "...", "description": "...", "date": "ISO"}],
      "variables": {
        "doc":  {"defs": [{"id": 1, "name": "...", "type": "text" | "number"
                                                    | "date" | "list",
                           "options": ["..."]}],
                 "values": {"<document_id>": {"<variable_id>": "value"}}},
        "code": {... same, keyed by tag_id ...}
      },
      "projectMemo": memo_id or null
    }

Pure Python on purpose: it is used by the web handlers and by
``database/copy.py``, and is easy to test on its own.
"""

MAX_SIZE = 2 * 1024 * 1024

LOGBOOK_KINDS = ('', 'reflection', 'decision', 'theory', 'field', 'todo')

VARIABLE_TYPES = ('text', 'number', 'date', 'list')
VARIABLE_SCOPES = ('doc', 'code')
MAX_VARIABLES = 200

MEMO_KINDS = (
    'free', 'project', 'inDocument', 'multimedia',
    'docset', 'tagset',
)


def blank():
    return {
        'v': 1,
        'favorites': [],
        'aliases': {},
        'shortcuts': {},
        'docsets': [],
        'tagsets': [],
        'memoMeta': {},
        'logbook': [],
        'external': [],
        'variables': {'doc': {'defs': [], 'values': {}},
                      'code': {'defs': [], 'values': {}}},
        'projectMemo': None,
    }


def _int(value):
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError("Expected an integer")
    return value


def _str(value, limit):
    if not isinstance(value, str):
        raise ValueError("Expected a string")
    return value[:limit]


def _logbook_kind(value):
    if value not in LOGBOOK_KINDS:
        raise ValueError("Unknown logbook entry kind")
    return value


def _int_list(value):
    if not isinstance(value, list):
        raise ValueError("Expected a list")
    return [_int(v) for v in value]


def _variables(obj):
    """Clean ``variables``: definitions and values for documents and codes."""
    if not isinstance(obj, dict):
        raise ValueError("variables must be an object")
    out = {}
    for scope in VARIABLE_SCOPES:
        part = obj.get(scope) or {}
        if not isinstance(part, dict):
            raise ValueError("variables.%s must be an object" % scope)
        defs, seen = [], set()
        for d in part.get('defs', []):
            vid = _int(d['id'])
            vtype = d.get('type', 'text')
            if vtype not in VARIABLE_TYPES or vid in seen:
                raise ValueError("Invalid variable definition")
            seen.add(vid)
            options = d.get('options', [])
            if not isinstance(options, list):
                raise ValueError("options must be a list")
            defs.append({
                'id': vid,
                'name': _str(d.get('name', ''), 100),
                'type': vtype,
                'options': [_str(o, 100) for o in options[:200]],
            })
        if len(defs) > MAX_VARIABLES:
            raise ValueError("Too many variables")
        values = {}
        raw = part.get('values', {})
        if not isinstance(raw, dict):
            raise ValueError("values must be an object")
        for key, row in raw.items():
            if not isinstance(row, dict):
                raise ValueError("values rows must be objects")
            clean = {
                str(_int(int(k))): _str(v if v is not None else '', 1000)
                for k, v in row.items() if int(k) in seen and v not in (None, '')
            }
            if clean:
                values[str(_int(int(key)))] = clean
        out[scope] = {'defs': defs, 'values': values}
    return out


def validate(obj):
    """Check ``obj`` and return a clean copy, or raise ``ValueError``.

    Unknown keys are dropped so that the document cannot grow unbounded.
    """
    if not isinstance(obj, dict):
        raise ValueError("Extras must be an object")
    out = blank()

    if 'favorites' in obj:
        out['favorites'] = _int_list(obj['favorites'])

    if 'aliases' in obj:
        if not isinstance(obj['aliases'], dict):
            raise ValueError("aliases must be an object")
        out['aliases'] = {
            str(_int(int(k))): _str(v, 100)
            for k, v in obj['aliases'].items() if v
        }

    if 'shortcuts' in obj:
        if not isinstance(obj['shortcuts'], dict):
            raise ValueError("shortcuts must be an object")
        out['shortcuts'] = {
            _str(k, 1): _int(v) for k, v in obj['shortcuts'].items()
            if len(k) == 1
        }

    for field, items_key in (('docsets', 'docs'), ('tagsets', 'tags')):
        if field in obj:
            if not isinstance(obj[field], list):
                raise ValueError("%s must be a list" % field)
            out[field] = [
                {
                    'id': _int(s['id']),
                    'name': _str(s['name'], 200),
                    items_key: _int_list(s[items_key]),
                }
                for s in obj[field]
            ]

    if 'memoMeta' in obj:
        if not isinstance(obj['memoMeta'], dict):
            raise ValueError("memoMeta must be an object")
        meta = {}
        for k, v in obj['memoMeta'].items():
            if v.get('kind') not in MEMO_KINDS:
                raise ValueError("Unknown memo kind")
            entry = {'kind': v['kind']}
            for key in ('docId', 'setId'):
                if v.get(key) is not None:
                    entry[key] = _int(v[key])
            if v.get('anchor') is not None:
                anchor = _int_list(v['anchor'])
                if len(anchor) != 2:
                    raise ValueError("Invalid anchor")
                entry['anchor'] = anchor
            meta[str(_int(int(k)))] = entry
        out['memoMeta'] = meta

    if 'logbook' in obj:
        if not isinstance(obj['logbook'], list):
            raise ValueError("logbook must be a list")
        out['logbook'] = [
            {
                'id': _int(e['id']),
                'date': _str(e.get('date', ''), 40),
                'updated': _str(e.get('updated', e.get('date', '')), 40),
                'user': _str(e.get('user', ''), 60),
                'title': _str(e.get('title', ''), 200),
                'text': _str(e.get('text', ''), 100000),
                'kind': _logbook_kind(e.get('kind', '')),
                'pinned': e.get('pinned', False) is True,
                'uid': _str(e.get('uid', ''), 36),
            }
            for e in obj['logbook']
        ]

    if 'external' in obj:
        if not isinstance(obj['external'], list):
            raise ValueError("external must be a list")
        out['external'] = [
            {
                'id': _int(e['id']),
                'name': _str(e.get('name', ''), 200),
                'location': _str(e.get('location', ''), 1000),
                'kind': _str(e.get('kind', ''), 40),
                'description': _str(e.get('description', ''), 5000),
                'date': _str(e.get('date', ''), 40),
            }
            for e in obj['external']
        ]

    if 'variables' in obj:
        out['variables'] = _variables(obj['variables'])

    if obj.get('projectMemo') is not None:
        out['projectMemo'] = _int(obj['projectMemo'])

    import json
    if len(json.dumps(out)) > MAX_SIZE:
        raise ValueError("Extras are too large")
    return out


def remap(data, documents, tags, memos):
    """Translate IDs after copying a project.

    ``documents``, ``tags`` and ``memos`` map old IDs to new IDs. References
    to things that were not copied are dropped.
    """
    data = validate(data)

    def keep(mapping, values):
        return [mapping[v] for v in values if v in mapping]

    out = blank()
    out['favorites'] = keep(tags, data['favorites'])
    out['aliases'] = {
        str(tags[int(k)]): v for k, v in data['aliases'].items()
        if int(k) in tags
    }
    out['shortcuts'] = {
        k: tags[v] for k, v in data['shortcuts'].items() if v in tags
    }
    out['docsets'] = [
        dict(s, docs=keep(documents, s['docs'])) for s in data['docsets']
    ]
    out['tagsets'] = [
        dict(s, tags=keep(tags, s['tags'])) for s in data['tagsets']
    ]
    for k, v in data['memoMeta'].items():
        if int(k) not in memos:
            continue
        entry = dict(v)
        if 'docId' in entry:
            if entry['docId'] not in documents:
                continue
            entry['docId'] = documents[entry['docId']]
        out['memoMeta'][str(memos[int(k)])] = entry
    for scope, mapping in (('doc', documents), ('code', tags)):
        part = data['variables'][scope]
        out['variables'][scope] = {
            'defs': part['defs'],
            'values': {str(mapping[int(k)]): v
                       for k, v in part['values'].items() if int(k) in mapping},
        }
    out['logbook'] = data['logbook']
    out['external'] = data['external']
    if data['projectMemo'] in memos:
        out['projectMemo'] = memos[data['projectMemo']]
    return out


def anonymize(data):
    """Remove personal data: authors of the logbook, external file paths."""
    data = validate(data)
    for entry in data['logbook']:
        entry['user'] = 'Usuario'
    for entry in data['external']:
        entry['location'] = ''
    return data
