import json
import os
import tempfile
import unittest

from joaqda import database, project_extras
from joaqda.database import models
from joaqda.team import sync


def new_db(folder, name):
    Session = database.connect('sqlite:///%s' % os.path.join(folder, name))
    db = Session()
    db.add(database.User(login='admin'))
    db.commit()
    return db


def new_project(db, member, uid=None):
    p = models.Project(name='Docentes', description='')
    db.add(p)
    db.flush()
    sync.init_project(db, p.id, member, uid=uid)
    db.commit()
    return p.id


def add_doc(db, pid, name='Entrevista 1', text='<p>Hola mundo</p>'):
    d = models.Document(project_id=pid, name=name, description='',
                        filename=name + '.txt', contents=text,
                        text_direction=models.TextDirection.LEFT_TO_RIGHT)
    db.add(d)
    db.flush()
    return d


def add_tag(db, pid, path):
    t = models.Tag(project_id=pid, path=path, description='')
    db.add(t)
    db.flush()
    return t


def add_high(db, doc, tags, start=0, end=4, snippet='Hola'):
    h = models.Highlight(document_id=doc.id, start_offset=start,
                         end_offset=end, snippet=snippet)
    db.add(h)
    db.flush()
    h.tags = list(tags)
    db.flush()
    return h


def set_extras(db, pid, data):
    row = db.query(models.ProjectExtras).get(pid)
    data = project_extras.validate(data)
    if row is None:
        db.add(models.ProjectExtras(project_id=pid, version=1,
                                    data=json.dumps(data)))
    else:
        row.version += 1
        row.data = json.dumps(data)
    db.flush()


def get_extras(db, pid):
    row = db.query(models.ProjectExtras).get(pid)
    return project_extras.validate(json.loads(row.data)) if row else \
        project_extras.blank()


def entry(i, title, text='x', user='Ana'):
    return {'id': i, 'date': '2026-12-01T10:00:00Z',
            'updated': '2026-12-01T10:00:00Z', 'user': user,
            'title': title, 'text': text}


def snapshot(db, pid):
    """Content of a project, independent of local ids."""
    docs = {d.id: d for d in db.query(models.Document).filter_by(
        project_id=pid)}
    tags = {t.id: t.path for t in db.query(models.Tag).filter_by(
        project_id=pid)}
    highs = sorted(
        (docs[h.document_id].name, h.start_offset, h.end_offset,
         tuple(sorted(t.path for t in h.tags)))
        for h in db.query(models.Highlight)
        if h.document_id in docs)
    memos = sorted((m.title, m.content) for m in
                   db.query(models.Memo).filter_by(project_id=pid))
    log = sorted((e['title'], e['text']) for e in get_extras(db, pid)[
        'logbook'])
    return {'docs': sorted(d.name for d in docs.values()),
            'tags': sorted(tags.values()), 'highs': highs,
            'memos': memos, 'log': log}


class SyncTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.a = new_db(self.tmp.name, 'a.sqlite3')
        self.b = new_db(self.tmp.name, 'b.sqlite3')
        self.pa = new_project(self.a, 'Ana')
        uid = self.a.query(models.SyncProject).get(self.pa).uid
        # B starts with unrelated numbering so local ids differ
        junk = new_project(self.b, 'Beto')
        self.b.query(models.SyncProject).filter_by(project_id=junk).delete()
        self.b.query(models.Project).filter_by(id=junk).delete()
        self.b.commit()
        self.pb = new_project(self.b, 'Beto', uid=uid)

    def tearDown(self):
        self.a.close()
        self.b.close()
        self.tmp.cleanup()

    def populate_a(self):
        d = add_doc(self.a, self.pa)
        t1 = add_tag(self.a, self.pa, 'Emoción')
        t2 = add_tag(self.a, self.pa, 'Emoción>Miedo')
        add_high(self.a, d, [t1, t2])
        self.a.add(models.Memo(project_id=self.pa, document_id=d.id,
                               user_login='admin', title='Idea',
                               content='primera'))
        set_extras(self.a, self.pa,
                   dict(project_extras.blank(),
                        logbook=[entry(1, 'Día 1', 'notas')]))
        self.a.commit()

    def pull(self, src, spid, dst, dpid):
        pkg = sync.build_package(src, spid, sync.manifest(dst, dpid))
        rep = sync.apply_package(dst, dpid, pkg)
        dst.commit()
        src.commit()
        return rep

    def test_full_copy_to_empty_project(self):
        self.populate_a()
        rep = self.pull(self.a, self.pa, self.b, self.pb)
        self.assertEqual(rep['conflicts'], [])
        self.assertEqual(rep['skipped'], [])
        self.assertEqual(snapshot(self.a, self.pa),
                         snapshot(self.b, self.pb))
        self.assertEqual(snapshot(self.b, self.pb)['highs'],
                         [('Entrevista 1', 0, 4,
                           ('Emoción', 'Emoción>Miedo'))])

    def test_second_sync_is_idempotent(self):
        self.populate_a()
        self.pull(self.a, self.pa, self.b, self.pb)
        before = snapshot(self.b, self.pb)
        rep = self.pull(self.a, self.pa, self.b, self.pb)
        self.assertEqual((rep['added'], rep['updated'], rep['deleted']),
                         (0, 0, 0))
        self.assertEqual(snapshot(self.b, self.pb), before)
        rep = self.pull(self.b, self.pb, self.a, self.pa)
        self.assertEqual((rep['added'], rep['updated'], rep['deleted']),
                         (0, 0, 0))

    def test_two_coders_segments_both_survive(self):
        self.populate_a()
        self.pull(self.a, self.pa, self.b, self.pb)
        db = self.b.query(models.Document).filter_by(
            project_id=self.pb).one()
        tag = add_tag(self.b, self.pb, 'Estrés')
        add_high(self.b, db, [tag], 5, 10, 'mundo')
        self.b.commit()
        da = self.a.query(models.Document).filter_by(
            project_id=self.pa).one()
        add_high(self.a, da, [], 0, 4, 'Hola')  # same span, other coder
        self.a.commit()
        self.pull(self.b, self.pb, self.a, self.pa)
        self.pull(self.a, self.pa, self.b, self.pb)
        sa, sb = snapshot(self.a, self.pa), snapshot(self.b, self.pb)
        self.assertEqual(sa, sb)
        self.assertEqual(len(sa['highs']), 3)
        self.assertIn('Estrés', sa['tags'])

    def test_same_tag_created_on_both_sides_is_not_duplicated(self):
        self.populate_a()
        add_tag(self.b, self.pb, 'Emoción')
        self.b.commit()
        self.pull(self.a, self.pa, self.b, self.pb)
        self.pull(self.b, self.pb, self.a, self.pa)
        self.pull(self.a, self.pa, self.b, self.pb)
        paths = snapshot(self.b, self.pb)['tags']
        self.assertEqual(paths.count('Emoción'), 1)
        self.assertEqual(snapshot(self.a, self.pa),
                         snapshot(self.b, self.pb))

    def test_deletion_spreads(self):
        self.populate_a()
        self.pull(self.a, self.pa, self.b, self.pb)
        h = self.b.query(models.Highlight).one()
        self.b.delete(h)
        m = self.b.query(models.Memo).one()
        self.b.delete(m)
        row = self.b.query(models.ProjectExtras).get(self.pb)
        self.b.commit()
        set_extras(self.b, self.pb, project_extras.blank())
        self.b.commit()
        del row
        rep = self.pull(self.b, self.pb, self.a, self.pa)
        self.assertEqual(rep['deleted'], 3)
        self.assertEqual(self.a.query(models.Highlight).count(), 0)
        self.assertEqual(snapshot(self.a, self.pa)['log'], [])

    def test_edit_conflict_reports_and_newest_wins(self):
        self.populate_a()
        self.pull(self.a, self.pa, self.b, self.pb)
        ma = self.a.query(models.Memo).one()
        ma.content = 'versión de Ana'
        self.a.commit()
        sync.reconcile(self.a, self.pa, now='2026-12-02T10:00:00.000000Z')
        mb = self.b.query(models.Memo).one()
        mb.content = 'versión de Beto'
        self.b.commit()
        sync.reconcile(self.b, self.pb, now='2026-12-02T11:00:00.000000Z')
        self.a.commit()
        rep = self.pull(self.b, self.pb, self.a, self.pa)
        self.assertEqual(len(rep['conflicts']), 1)
        c = rep['conflicts'][0]
        self.assertEqual((c['kind'], c['kept']), ('memo', 'remote'))
        self.assertEqual(self.a.query(models.Memo).one().content,
                         'versión de Beto')
        rep = self.pull(self.a, self.pa, self.b, self.pb)
        self.assertEqual(rep['conflicts'], [])
        self.assertEqual(self.b.query(models.Memo).one().content,
                         'versión de Beto')

    def test_older_change_does_not_overwrite_and_is_reported(self):
        self.populate_a()
        self.pull(self.a, self.pa, self.b, self.pb)
        mb = self.b.query(models.Memo).one()
        mb.content = 'Beto, temprano'
        self.b.commit()
        sync.reconcile(self.b, self.pb, now='2026-12-02T09:00:00.000000Z')
        ma = self.a.query(models.Memo).one()
        ma.content = 'Ana, tarde'
        self.a.commit()
        sync.reconcile(self.a, self.pa, now='2026-12-02T12:00:00.000000Z')
        self.b.commit()
        self.a.commit()
        # The older edit is not even sent; the person who loses it is the
        # one who learns about it when pulling the newer version.
        self.pull(self.b, self.pb, self.a, self.pa)
        self.assertEqual(self.a.query(models.Memo).one().content,
                         'Ana, tarde')
        rep = self.pull(self.a, self.pa, self.b, self.pb)
        self.assertEqual([c['kept'] for c in rep['conflicts']], ['remote'])
        self.assertEqual(self.b.query(models.Memo).one().content,
                         'Ana, tarde')

    def test_sequential_edit_is_not_a_conflict(self):
        self.populate_a()
        self.pull(self.a, self.pa, self.b, self.pb)
        mb = self.b.query(models.Memo).one()
        mb.content = 'Beto edita'
        self.b.commit()
        rep = self.pull(self.b, self.pb, self.a, self.pa)
        self.assertEqual(rep['conflicts'], [])
        self.assertEqual(rep['updated'], 1)
        self.assertEqual(self.a.query(models.Memo).one().content,
                         'Beto edita')

    def test_package_rules(self):
        self.populate_a()
        pkg = sync.build_package(self.a, self.pa)
        with self.assertRaises(sync.SyncError):
            sync.apply_package(self.a, self.pa, pkg)  # own package
        other = new_db(self.tmp.name, 'c.sqlite3')
        pc = new_project(other, 'Carla')
        with self.assertRaises(sync.SyncError):
            sync.apply_package(other, pc, pkg)  # other project
        other.close()
        bad = dict(pkg, format=99)
        with self.assertRaises(sync.SyncError):
            sync.apply_package(self.b, self.pb, bad)

    def test_highlight_with_missing_document_is_skipped(self):
        self.populate_a()
        pkg = sync.build_package(self.a, self.pa)
        pkg['entities'] = [e for e in pkg['entities']
                           if e['kind'] != 'document']
        rep = sync.apply_package(self.b, self.pb, pkg)
        self.assertTrue(rep['skipped'])
        self.assertEqual(self.b.query(models.Highlight).count(), 0)


if __name__ == '__main__':
    unittest.main()
