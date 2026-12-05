import datetime
import os
import sqlite3
import tempfile
import unittest

from joaqda.team import backup, crypto

UTC = datetime.timezone.utc


def make_db(path, rows=('a',)):
    c = sqlite3.connect(path)
    c.execute('CREATE TABLE IF NOT EXISTS t (v TEXT)')
    c.executemany('INSERT INTO t VALUES (?)', [(r,) for r in rows])
    c.commit()
    c.close()


def values(path):
    c = sqlite3.connect(path)
    try:
        return [r[0] for r in c.execute('SELECT v FROM t ORDER BY rowid')]
    finally:
        c.close()


class CryptoTest(unittest.TestCase):
    def test_roundtrip_and_wrong_passphrase(self):
        blob = crypto.seal(b'secreto', 'clave')
        self.assertNotIn(b'secreto', blob)
        self.assertEqual(crypto.open_blob(blob, 'clave'), b'secreto')
        with self.assertRaises(crypto.DecryptError):
            crypto.open_blob(blob, 'otra')

    def test_tampering_detected(self):
        blob = bytearray(crypto.seal(b'datos', 'k'))
        blob[-1] ^= 1
        with self.assertRaises(crypto.DecryptError):
            crypto.open_blob(bytes(blob), 'k')

    def test_not_encrypted(self):
        with self.assertRaises(crypto.DecryptError):
            crypto.open_blob(b'hola mundo, esto no esta cifrado....', 'k')

    def test_team_key_and_signature(self):
        key = crypto.new_team_key()
        blob = crypto.seal_with_key(b'x', key)
        self.assertEqual(crypto.open_with_key(blob, key), b'x')
        with self.assertRaises(crypto.DecryptError):
            crypto.open_with_key(blob, crypto.new_team_key())
        sk = crypto.new_signing_key()
        pub = crypto.public_bytes(sk)
        sig = crypto.sign(sk, b'msg')
        self.assertTrue(crypto.verify(pub, sig, b'msg'))
        self.assertFalse(crypto.verify(pub, sig, b'otro'))
        self.assertFalse(crypto.verify(b'short', sig, b'msg'))


class BackupTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = self.tmp.name
        self.db = os.path.join(self.dir, 'p.sqlite3')
        self.out = os.path.join(self.dir, 'bk')
        make_db(self.db, ['uno', 'dos'])

    def tearDown(self):
        self.tmp.cleanup()

    def test_backup_is_encrypted_and_verifies(self):
        p = backup.create_backup(self.db, self.out, 'pw')
        with open(p, 'rb') as fp:
            self.assertNotIn(b'SQLite', fp.read())
        meta = backup.verify_backup(p, 'pw')
        self.assertIn('sha256', meta)
        with self.assertRaises(crypto.DecryptError):
            backup.verify_backup(p, 'mala')

    def test_corrupt_database_is_not_backed_up(self):
        with open(self.db, 'wb') as fp:
            fp.write(b'esto no es sqlite' * 100)
        with self.assertRaises(Exception):
            backup.create_backup(self.db, self.out, 'pw')
        self.assertEqual(backup.list_backups(self.out), [])

    def test_restore_keeps_safety_copy(self):
        p = backup.create_backup(self.db, self.out, 'pw')
        make_db(self.db, ['tres'])
        self.assertEqual(values(self.db), ['uno', 'dos', 'tres'])
        safety = backup.restore_backup(p, 'pw', self.db)
        self.assertEqual(values(self.db), ['uno', 'dos'])
        self.assertEqual(values(safety), ['uno', 'dos', 'tres'])

    def test_wrong_passphrase_leaves_database_untouched(self):
        p = backup.create_backup(self.db, self.out, 'pw')
        make_db(self.db, ['tres'])
        with self.assertRaises(crypto.DecryptError):
            backup.restore_backup(p, 'mala', self.db)
        self.assertEqual(values(self.db), ['uno', 'dos', 'tres'])
        self.assertEqual(
            [n for n in os.listdir(self.dir) if n.endswith('.part')], [])

    def test_damaged_backup_leaves_database_untouched(self):
        p = backup.create_backup(self.db, self.out, 'pw')
        with open(p, 'r+b') as fp:
            fp.seek(60)
            fp.write(b'\x00\x01\x02')
        with self.assertRaises(crypto.DecryptError):
            backup.restore_backup(p, 'pw', self.db)
        self.assertEqual(values(self.db), ['uno', 'dos'])

    def test_staged_restore_applies_on_next_start(self):
        p = backup.create_backup(self.db, self.out, 'pw')
        make_db(self.db, ['tres'])
        backup.stage_restore(p, 'pw', self.db)
        self.assertEqual(values(self.db), ['uno', 'dos', 'tres'])  # untouched
        safety = backup.apply_pending(self.db)
        self.assertEqual(values(self.db), ['uno', 'dos'])
        self.assertEqual(values(safety), ['uno', 'dos', 'tres'])
        self.assertIsNone(backup.apply_pending(self.db))

    def test_staging_with_wrong_passphrase_stages_nothing(self):
        p = backup.create_backup(self.db, self.out, 'pw')
        with self.assertRaises(crypto.DecryptError):
            backup.stage_restore(p, 'mala', self.db)
        self.assertFalse(os.path.exists(self.db + backup.PENDING))

    def test_prune_rotation(self):
        base = datetime.datetime(2026, 12, 1, 12, tzinfo=UTC)
        for i in range(60):
            backup.create_backup(self.db, self.out, 'pw',
                                 now=base - datetime.timedelta(days=i))
        removed = backup.prune(self.out, daily=7, weekly=4, monthly=6)
        left = backup.list_backups(self.out)
        self.assertTrue(removed)
        self.assertLess(len(left), 60)
        self.assertEqual(left[0]['when'], base)
        days = {b['when'].date() for b in left}
        for i in range(7):
            self.assertIn((base - datetime.timedelta(days=i)).date(), days)

    def test_scheduler_run_once(self):
        s = backup.Scheduler(self.db, self.out, 'pw')
        s.run_once()
        self.assertIsNotNone(s.last_ok)
        self.assertEqual(len(backup.list_backups(self.out)), 1)
        s2 = backup.Scheduler(os.path.join(self.dir, 'nada'), self.out, 'pw')
        s2.run_once()
        self.assertIsNotNone(s2.last_error)


if __name__ == '__main__':
    unittest.main()
