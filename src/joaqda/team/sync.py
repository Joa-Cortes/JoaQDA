"""Merge several copies of one project, element by element.

Every copy numbers its documents, codes, segments and memos on its own, so
integer ids cannot identify them across copies. ``SyncMeta`` gives each shared
element a ``uid``, plus its author and time of last change.

* ``reconcile`` scans the project and keeps ``SyncMeta`` up to date: new
  elements get a uid, changed ones a new time, missing ones become tombstones.
* ``manifest`` / ``build_package`` say what changed; a package holds elements
  only (JSON-able), encryption and signing live in ``package_io``.
* ``apply_package`` merges a package: newer change wins per element, and every
  case where two people changed the same element is returned as a conflict.
  Nothing is lost silently: the caller makes a backup first.

Elements: ``document``, ``tag``, ``highlight`` (segment), ``memo`` and
``logbook`` (journal entry, stored inside the project extras).
"""

import datetime
import hashlib
import json
import uuid

from sqlalchemy import select

from .. import project_extras
from ..database import models

KINDS = ('document', 'tag', 'highlight', 'memo', 'logbook')
FORMAT = 1


class SyncError(Exception):
    pass


def now_iso():
    return datetime.datetime.now(datetime.timezone.utc).strftime(
        '%Y-%m-%dT%H:%M:%S.%fZ')


def _iso(value):
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=datetime.timezone.utc)
    return value.astimezone(datetime.timezone.utc).strftime(
        '%Y-%m-%dT%H:%M:%S.%fZ')


def _parse(value):
    return datetime.datetime.strptime(
        value, '%Y-%m-%dT%H:%M:%S.%fZ'
    ).replace(tzinfo=datetime.timezone.utc)


def _digest(data):
    blob = json.dumps(data, sort_keys=True, ensure_ascii=False,
                      separators=(',', ':'))
    return hashlib.sha1(blob.encode('utf-8')).hexdigest()


def _newer(a, b):
    """True if change ``a`` (updated, author) wins over ``b``."""
    return (a[0], a[1]) > (b[0], b[1])


# --------------------------------------------------------------------- setup

def init_project(db, project_id, member, uid=None):
    """Mark a project as a team project (creating its shared uid)."""
    row = db.query(models.SyncProject).get(project_id)
    if row is None:
        row = models.SyncProject(project_id=project_id,
                                 uid=uid or str(uuid.uuid4()),
                                 member=member[:60])
        db.add(row)
    else:
        row.member = member[:60]
    db.flush()
    return row


def _project(db, project_id):
    row = db.query(models.SyncProject).get(project_id)
    if row is None:
        raise SyncError("This project is not part of a team")
    return row


# ------------------------------------------------------------------ scanning

def _load_extras(db, project_id):
    row = db.query(models.ProjectExtras).get(project_id)
    if row is None:
        return None, project_extras.blank()
    return row, project_extras.validate(json.loads(row.data))


def _save_extras(db, project_id, row, data):
    data = project_extras.validate(data)
    if row is None:
        row = models.ProjectExtras(project_id=project_id, version=1,
                                   data=json.dumps(data))
        db.add(row)
    else:
        row.version += 1
        row.data = json.dumps(data)
    db.flush()


def _scan(db, project_id):
    """Raw state of the project, with local ids."""
    D = models.Document.__table__
    T = models.Tag.__table__
    H = models.Highlight.__table__
    M = models.Memo.__table__
    HT = models.highlight_tags
    docs = {
        r['id']: {'name': r['name'], 'description': r['description'],
                  'filename': r['filename'],
                  'text_direction': r['text_direction'].name,
                  'contents': r['contents']}
        for r in db.execute(select([
            D.c.id, D.c.name, D.c.description, D.c.filename,
            D.c.text_direction, D.c.contents,
        ]).where(D.c.project_id == project_id))
    }
    tags = {
        r['id']: {'path': r['path'], 'description': r['description']}
        for r in db.execute(T.select().where(T.c.project_id == project_id))
    }
    highs = {}
    if docs:
        for r in db.execute(H.select().where(
                H.c.document_id.in_(list(docs)))):
            highs[r['id']] = {
                'doc': r['document_id'], 'start': r['start_offset'],
                'end': r['end_offset'], 'snippet': r['snippet'],
                'tags': [],
            }
        for r in db.execute(HT.select()):
            if r['highlight_id'] in highs:
                highs[r['highlight_id']]['tags'].append(r['tag_id'])
    memos = {
        r['id']: {'title': r['title'], 'content': r['content'],
                  'doc': r['document_id'], 'tag': r['tag_id'],
                  'user': r['user_login'], 'created': _iso(r['created']),
                  'updated': _iso(r['updated'])}
        for r in db.execute(M.select().where(M.c.project_id == project_id))
    }
    return docs, tags, highs, memos


def _wire(kind, raw, uid_of):
    """Element data with local ids replaced by uids."""
    if kind == 'highlight':
        out = dict(raw)
        out['doc'] = uid_of('document', raw['doc'])
        out['tags'] = sorted(uid_of('tag', t) for t in raw['tags'])
        return out
    if kind == 'memo':
        out = dict(raw)
        out['doc'] = (uid_of('document', raw['doc'])
                      if raw['doc'] is not None else None)
        out['tag'] = (uid_of('tag', raw['tag'])
                      if raw['tag'] is not None else None)
        return out
    return dict(raw)


def _meta_rows(db, project_id):
    return db.query(models.SyncMeta).filter(
        models.SyncMeta.project_id == project_id).all()


def _canon(db, uid):
    a = db.query(models.SyncAlias).get(uid)
    return a.canonical if a is not None else uid


def reconcile(db, project_id, overrides=None, now=None):
    """Bring ``SyncMeta`` in line with the project. Returns the wire data.

    ``overrides`` maps uid to ``(author, updated)`` for elements just written
    by ``apply_package``, so they keep the remote author and time.
    """
    sp = _project(db, project_id)
    overrides = overrides or {}
    now = now or now_iso()
    docs, tags, highs, memos = _scan(db, project_id)
    raws = {'document': docs, 'tag': tags, 'highlight': highs, 'memo': memos}
    metas = _meta_rows(db, project_id)
    by_local = {(m.kind, m.local_id): m for m in metas
                if not m.deleted and m.local_id is not None}
    by_uid = {m.uid: m for m in metas}

    def stamp(uid):
        return overrides.get(uid, (sp.member, now))

    # 1. uids for every local element (documents and tags first: others
    #    refer to them)
    for kind in ('document', 'tag', 'highlight', 'memo'):
        for lid in raws[kind]:
            if (kind, lid) not in by_local:
                m = models.SyncMeta(
                    uid=str(uuid.uuid4()), project_id=project_id, kind=kind,
                    local_id=lid, author=sp.member, updated=now, digest='',
                    base='', deleted=False)
                db.add(m)
                by_local[(kind, lid)] = m
                by_uid[m.uid] = m

    def uid_of(kind, lid):
        m = by_local.get((kind, lid))
        return m.uid if m is not None else 'missing-%s-%s' % (kind, lid)

    # 2. digests, changes
    wire = {}
    for kind in ('document', 'tag', 'highlight', 'memo'):
        for lid, raw in raws[kind].items():
            m = by_local[(kind, lid)]
            data = _wire(kind, raw, uid_of)
            wire[m.uid] = data
            d = _digest(data)
            if m.digest != d:
                author, updated = stamp(m.uid)
                m.digest = d
                m.author = author
                m.updated = updated

    # 3. tombstones
    for m in metas:
        if m.deleted or m.kind == 'logbook':
            continue
        if m.local_id not in raws[m.kind]:
            m.deleted = True
            m.local_id = None
            author, updated = stamp(m.uid)
            m.author, m.updated = author, updated

    # 4. journal entries (live inside the extras document)
    row, extras = _load_extras(db, project_id)
    changed = False
    seen = set()
    for entry in extras['logbook']:
        if not entry.get('uid'):
            entry['uid'] = str(uuid.uuid4())
            changed = True
        uid = entry['uid']
        seen.add(uid)
        data = {k: v for k, v in entry.items() if k not in ('id', 'uid')}
        d = _digest(data)
        m = by_uid.get(uid)
        if m is None:
            author, updated = stamp(uid)
            m = models.SyncMeta(
                uid=uid, project_id=project_id, kind='logbook',
                local_id=None, author=entry.get('user') or author,
                updated=updated, digest=d, base='', deleted=False)
            m.author = author
            db.add(m)
            by_uid[uid] = m
        elif m.digest != d or m.deleted:
            author, updated = stamp(uid)
            m.digest = d
            m.author, m.updated = author, updated
            m.deleted = False
        wire[uid] = data
    for m in metas:
        if m.kind == 'logbook' and not m.deleted and m.uid not in seen:
            m.deleted = True
            author, updated = stamp(m.uid)
            m.author, m.updated = author, updated
    if changed:
        _save_extras(db, project_id, row, extras)
    db.flush()
    return wire


# ----------------------------------------------------------------- packages

def manifest(db, project_id):
    """``{uid: [updated, author, deleted, digest]}`` of every element."""
    reconcile(db, project_id)
    return {
        m.uid: [m.updated, m.author, bool(m.deleted), m.digest]
        for m in _meta_rows(db, project_id)
    }


def build_package(db, project_id, remote_manifest=None):
    """Elements the other side lacks or has older.

    With ``remote_manifest=None`` everything is included (first exchange or
    a file sent by mail).
    """
    sp = _project(db, project_id)
    wire = reconcile(db, project_id)
    metas = _meta_rows(db, project_id)
    local_to_uid = {(m.kind, m.local_id): m.uid for m in metas
                    if not m.deleted and m.local_id is not None}
    del local_to_uid  # only the wire data is needed
    entities = []
    for m in sorted(metas, key=lambda x: (KINDS.index(x.kind), x.updated)):
        remote = (remote_manifest or {}).get(m.uid)
        send = remote is None or _newer((m.updated, m.author),
                                        (remote[0], remote[1]))
        if remote is not None and remote[3] == m.digest \
                and bool(remote[2]) == bool(m.deleted):
            send = False
        if remote is not None and remote[3] == m.digest:
            m.base = m.digest
        if not send:
            continue
        m.base = m.digest  # last state shared with the other copy
        item = {'uid': m.uid, 'kind': m.kind, 'author': m.author,
                'updated': m.updated, 'deleted': bool(m.deleted)}
        if not m.deleted:
            data = dict(wire[m.uid])
            if (m.kind == 'document' and remote is not None
                    and remote[3] == m.digest):
                data.pop('contents', None)
            item['data'] = data
        entities.append(item)
    return {'format': FORMAT, 'project': sp.uid, 'member': sp.member,
            'created': now_iso(), 'entities': entities}


# ------------------------------------------------------------------- applying

class Report(dict):
    def __init__(self):
        super().__init__(added=0, updated=0, deleted=0, unchanged=0,
                         skipped=[], conflicts=[])


def _label(kind, data):
    if not data:
        return ''
    if kind == 'document':
        return data.get('name', '')
    if kind == 'tag':
        return data.get('path', '')
    if kind == 'highlight':
        return (data.get('snippet') or '')[:60]
    return data.get('title', '') or (data.get('text') or '')[:60]


def apply_package(db, project_id, package, now=None):
    """Merge a package into the project and report what happened."""
    sp = _project(db, project_id)
    if not isinstance(package, dict) or package.get('format') != FORMAT:
        raise SyncError("Unknown package format")
    if package.get('project') != sp.uid:
        raise SyncError("This package belongs to another project")
    if package.get('member') == sp.member:
        raise SyncError("This package was made by you")
    reconcile(db, project_id, now=now)
    report = Report()
    overrides = {}
    metas = {m.uid: m for m in _meta_rows(db, project_id)}
    P = project_id

    def meta_for(uid):
        uid = _canon(db, uid)
        return metas.get(uid), uid

    def local_of(kind, uid):
        m, _ = meta_for(uid)
        if m is None or m.deleted or m.kind != kind or m.local_id is None:
            return None
        return m.local_id

    order = {k: i for i, k in enumerate(KINDS)}
    items = sorted(package['entities'], key=lambda e: order.get(e['kind'], 9))
    tag_by_path = {
        m.local_id: m for m in metas.values()
        if m.kind == 'tag' and not m.deleted
    }
    path_to_meta = {}
    for t in db.query(models.Tag).filter(models.Tag.project_id == P):
        if t.id in tag_by_path:
            path_to_meta[t.path] = tag_by_path[t.id]

    extras_row, extras = _load_extras(db, P)
    extras_dirty = False

    for e in items:
        kind, uid = e['kind'], e['uid']
        if kind not in KINDS:
            continue
        remote = (e['updated'], e['author'])
        data = e.get('data')
        m, canon = meta_for(uid)

        if m is None and kind == 'tag' and not e['deleted'] \
                and data['path'] in path_to_meta:
            m = path_to_meta[data['path']]
            canon = m.uid
            db.add(models.SyncAlias(uid=uid, canonical=canon))
            db.flush()
        label = _label(kind, data)

        if m is None:
            m = models.SyncMeta(
                uid=uid, project_id=P, kind=kind, local_id=None,
                author=e['author'], updated=e['updated'], digest='',
                base='', deleted=bool(e['deleted']))
            db.add(m)
            metas[uid] = m
            if e['deleted']:
                report['unchanged'] += 1
                continue
            ok = _write(db, P, kind, m, data, local_of, extras,
                        create=True)
            if ok is None:
                report['skipped'].append(
                    {'kind': kind, 'label': label,
                     'why': 'missing reference'})
                m.deleted = True
                continue
            if kind == 'logbook':
                extras_dirty = True
            overrides[uid] = remote
            report['added'] += 1
            continue

        local = (m.updated, m.author)
        incoming = _digest_for(e)
        edited_here = m.digest != m.base and not m.deleted
        if incoming == m.digest:
            m.base = m.digest
            report['unchanged'] += 1
            continue
        if not _newer(remote, local):
            if edited_here and incoming != m.base and not e['deleted']:
                report['conflicts'].append({
                    'kind': kind, 'label': label, 'kept': 'local',
                    'local_author': m.author,
                    'remote_author': e['author']})
            else:
                report['unchanged'] += 1
            continue

        both = (edited_here and not e['deleted'] and incoming != m.base)
        if e['deleted']:
            if not m.deleted:
                _delete(db, P, kind, m, extras)
                if kind == 'logbook':
                    extras_dirty = True
                report['deleted'] += 1
            m.deleted = True
            m.author, m.updated = e['author'], e['updated']
            continue
        if m.deleted:
            # element deleted here, edited there later: bring it back
            m.deleted = False
            m.local_id = None
            ok = _write(db, P, kind, m, data, local_of, extras, create=True)
            if ok is None:
                m.deleted = True
                report['skipped'].append(
                    {'kind': kind, 'label': label,
                     'why': 'missing reference'})
                continue
            report['added'] += 1
        else:
            ok = _write(db, P, kind, m, data, local_of, extras, create=False)
            if ok is None:
                report['skipped'].append(
                    {'kind': kind, 'label': label,
                     'why': 'missing reference'})
                continue
            report['updated'] += 1
        if kind == 'logbook':
            extras_dirty = True
        overrides[canon] = remote
        if both:
            report['conflicts'].append({
                'kind': kind, 'label': label, 'kept': 'remote',
                'local_author': m.author, 'remote_author': e['author']})

    if extras_dirty:
        _save_extras(db, P, extras_row, extras)
    db.flush()
    for uid, (a, u) in overrides.items():
        mm = metas.get(uid)
        if mm is not None:
            mm.author, mm.updated = a, u
    db.flush()
    reconcile(db, P, overrides=overrides, now=now)
    for uid in overrides:
        mm = metas.get(uid)
        if mm is not None:
            mm.base = mm.digest
    for mm in metas.values():
        if mm.deleted:
            mm.base = mm.digest
    db.flush()
    return report


def _digest_for(e):
    """Digest of the incoming element, as ``reconcile`` would compute it."""
    return _digest(e['data']) if e.get('data') is not None else ''


def _delete(db, project_id, kind, m, extras):
    if kind == 'logbook':
        extras['logbook'] = [x for x in extras['logbook']
                             if x.get('uid') != m.uid]
        return
    table = {'document': models.Document, 'tag': models.Tag,
             'highlight': models.Highlight, 'memo': models.Memo}[kind]
    obj = db.query(table).get(m.local_id)
    if obj is not None:
        db.delete(obj)
        db.flush()
    m.local_id = None


def _write(db, project_id, kind, m, data, local_of, extras, create):
    """Create or update the local element. None if a reference is missing."""
    if kind == 'logbook':
        entry = dict(data)
        entry['uid'] = m.uid
        entries = extras['logbook']
        for i, old in enumerate(entries):
            if old.get('uid') == m.uid:
                entry['id'] = old['id']
                entries[i] = entry
                break
        else:
            entry['id'] = max([x['id'] for x in entries] + [0]) + 1
            entries.append(entry)
        return True

    if kind == 'document':
        values = dict(
            name=data['name'], description=data['description'],
            filename=data['filename'],
            text_direction=models.TextDirection[data['text_direction']])
        if create:
            if 'contents' not in data:
                return None
            obj = models.Document(project_id=project_id,
                                  contents=data['contents'], **values)
            db.add(obj)
        else:
            obj = db.query(models.Document).get(m.local_id)
            for k, v in values.items():
                setattr(obj, k, v)
            if 'contents' in data:
                obj.contents = data['contents']
    elif kind == 'tag':
        if create:
            obj = models.Tag(project_id=project_id, path=data['path'],
                             description=data['description'])
            db.add(obj)
        else:
            obj = db.query(models.Tag).get(m.local_id)
            obj.path = data['path']
            obj.description = data['description']
    elif kind == 'highlight':
        doc = local_of('document', data['doc'])
        if doc is None:
            return None
        tag_ids = [local_of('tag', t) for t in data['tags']]
        tag_ids = [t for t in tag_ids if t is not None]
        if create:
            obj = models.Highlight(
                document_id=doc, start_offset=data['start'],
                end_offset=data['end'], snippet=data['snippet'])
            db.add(obj)
        else:
            obj = db.query(models.Highlight).get(m.local_id)
            obj.document_id = doc
            obj.start_offset = data['start']
            obj.end_offset = data['end']
            obj.snippet = data['snippet']
        obj.tags = [db.query(models.Tag).get(t) for t in tag_ids]
    elif kind == 'memo':
        doc = local_of('document', data['doc']) if data['doc'] else None
        tag = local_of('tag', data['tag']) if data['tag'] else None
        values = dict(
            title=data['title'], content=data['content'],
            document_id=doc, tag_id=tag, user_login=data['user'][:30],
            created=_parse(data['created']), updated=_parse(data['updated']))
        if create:
            obj = models.Memo(project_id=project_id, **values)
            db.add(obj)
        else:
            obj = db.query(models.Memo).get(m.local_id)
            for k, v in values.items():
                setattr(obj, k, v)
    else:
        return None
    db.flush()
    m.local_id = obj.id
    return True
