"""Automatic encrypted backups of the project database, and recovery.

* ``create_backup`` takes a consistent copy with SQLite's online backup API
  (safe while the app is running), checks it, compresses and encrypts it.
* ``prune`` keeps the last N daily, weekly and monthly copies.
* ``verify_backup`` decrypts and runs ``PRAGMA integrity_check`` without
  touching the live database.
* ``restore_backup`` never overwrites anything before the copy is verified,
  and keeps the previous database next to it.
"""

import datetime
import gzip
import hashlib
import json
import logging
import os
import re
import shutil
import sqlite3
import tempfile
import threading

from . import crypto

logger = logging.getLogger(__name__)

SUFFIX = '.jqbackup'
NAME_RE = re.compile(r'^joaqda-(\d{8}T\d{6}Z)' + re.escape(SUFFIX) + r'$')
HEADER = b'JQBK1\n'


class BackupError(Exception):
    pass


def _now():
    return datetime.datetime.now(datetime.timezone.utc)


def _check_sqlite(path):
    conn = sqlite3.connect('file:%s?mode=ro' % path.replace('\\', '/'),
                           uri=True)
    try:
        rows = conn.execute('PRAGMA integrity_check').fetchall()
        return rows == [('ok',)]
    except sqlite3.DatabaseError:
        return False
    finally:
        conn.close()


def _snapshot(db_path, dest):
    src = sqlite3.connect(db_path)
    try:
        dst = sqlite3.connect(dest)
        try:
            src.backup(dst)
        finally:
            dst.close()
    finally:
        src.close()


def create_backup(db_path, dest_dir, passphrase, now=None):
    """Create one encrypted backup; return its path."""
    if not os.path.exists(db_path):
        raise BackupError("Database not found")
    os.makedirs(dest_dir, exist_ok=True)
    now = now or _now()
    stamp = now.strftime('%Y%m%dT%H%M%SZ')
    final = os.path.join(dest_dir, 'joaqda-%s%s' % (stamp, SUFFIX))
    with tempfile.TemporaryDirectory(prefix='jq_bk_') as tmp:
        snap = os.path.join(tmp, 'snap.sqlite3')
        _snapshot(db_path, snap)
        if not _check_sqlite(snap):
            raise BackupError("The database failed its integrity check; "
                              "no backup was written")
        with open(snap, 'rb') as fp:
            raw = fp.read()
        meta = json.dumps({
            'created': now.isoformat(), 'size': len(raw),
            'sha256': hashlib.sha256(raw).hexdigest(),
        }, sort_keys=True).encode('utf-8')
        payload = HEADER + len(meta).to_bytes(4, 'big') + meta \
            + gzip.compress(raw, 6)
        sealed = crypto.seal(payload, passphrase)
        part = final + '.part'
        with open(part, 'wb') as fp:
            fp.write(sealed)
            fp.flush()
            os.fsync(fp.fileno())
        os.replace(part, final)
    return final


def _read(path, passphrase):
    with open(path, 'rb') as fp:
        blob = fp.read()
    payload = crypto.open_blob(blob, passphrase)
    if payload[:len(HEADER)] != HEADER:
        raise BackupError("Unknown backup format")
    n = int.from_bytes(payload[len(HEADER):len(HEADER) + 4], 'big')
    start = len(HEADER) + 4
    meta = json.loads(payload[start:start + n].decode('utf-8'))
    raw = gzip.decompress(payload[start + n:])
    if hashlib.sha256(raw).hexdigest() != meta['sha256']:
        raise BackupError("Backup contents do not match their checksum")
    return meta, raw


def verify_backup(path, passphrase):
    """Return the backup's metadata, or raise. Never touches the live DB."""
    meta, raw = _read(path, passphrase)
    with tempfile.TemporaryDirectory(prefix='jq_vf_') as tmp:
        probe = os.path.join(tmp, 'probe.sqlite3')
        with open(probe, 'wb') as fp:
            fp.write(raw)
        if not _check_sqlite(probe):
            raise BackupError("The backup holds a damaged database")
    return meta


def list_backups(dest_dir):
    """Backups newest first: ``[{'path', 'name', 'when', 'size'}]``."""
    out = []
    if not os.path.isdir(dest_dir):
        return out
    for name in os.listdir(dest_dir):
        m = NAME_RE.match(name)
        if not m:
            continue
        when = datetime.datetime.strptime(
            m.group(1), '%Y%m%dT%H%M%SZ'
        ).replace(tzinfo=datetime.timezone.utc)
        path = os.path.join(dest_dir, name)
        out.append({'path': path, 'name': name, 'when': when,
                    'size': os.path.getsize(path)})
    out.sort(key=lambda b: b['when'], reverse=True)
    return out


def prune(dest_dir, daily=7, weekly=4, monthly=6):
    """Keep the newest backup of each of the last N days, weeks and months.

    The newest backup is always kept. Returns the list of deleted names.
    """
    backups = list_backups(dest_dir)
    keep = set()
    seen = {'d': set(), 'w': set(), 'm': set()}
    limits = {'d': daily, 'w': weekly, 'm': monthly}
    for b in backups:  # newest first
        d = b['when'].date()
        iso = d.isocalendar()
        keys = {'d': d, 'w': (iso[0], iso[1]), 'm': (d.year, d.month)}
        for kind, key in keys.items():
            if key in seen[kind]:
                continue
            if len(seen[kind]) < limits[kind]:
                seen[kind].add(key)
                keep.add(b['name'])
    if backups:
        keep.add(backups[0]['name'])
    removed = []
    for b in backups:
        if b['name'] not in keep:
            os.remove(b['path'])
            removed.append(b['name'])
    return removed


def restore_backup(path, passphrase, target_db):
    """Replace ``target_db`` by the backup, after verifying it.

    The current file is kept as ``<target>.before-restore-<stamp>``.
    The caller must have closed every connection to ``target_db``.
    Returns the path of that safety copy (or None if there was no file).
    """
    meta, raw = _read(path, passphrase)
    folder = os.path.dirname(os.path.abspath(target_db))
    os.makedirs(folder, exist_ok=True)
    fd, probe = tempfile.mkstemp(prefix='restore-', suffix='.part',
                                 dir=folder)
    try:
        with os.fdopen(fd, 'wb') as fp:
            fp.write(raw)
        if not _check_sqlite(probe):
            raise BackupError("The backup holds a damaged database")
        safety = None
        if os.path.exists(target_db):
            safety = '%s.before-restore-%s' % (
                target_db, _now().strftime('%Y%m%dT%H%M%SZ'))
            shutil.copy2(target_db, safety)
        for ext in ('-wal', '-shm'):
            if os.path.exists(target_db + ext):
                os.remove(target_db + ext)
        os.replace(probe, target_db)
        return safety
    finally:
        if os.path.exists(probe):
            os.remove(probe)


class Scheduler:
    """Run a backup every ``interval`` seconds in a background thread."""

    def __init__(self, db_path, dest_dir, passphrase, interval=3600,
                 keep=(7, 4, 6)):
        self.db_path = db_path
        self.dest_dir = dest_dir
        self.passphrase = passphrase
        self.interval = interval
        self.keep = keep
        self.last_ok = None
        self.last_error = None
        self._stop = threading.Event()
        self._thread = None

    def run_once(self):
        try:
            create_backup(self.db_path, self.dest_dir, self.passphrase)
            prune(self.dest_dir, *self.keep)
            self.last_ok = _now()
            self.last_error = None
        except Exception as e:  # keep the thread alive; report in the UI
            logger.exception("Backup failed")
            self.last_error = str(e)

    def _loop(self):
        while not self._stop.is_set():
            self.run_once()
            self._stop.wait(self.interval)

    def start(self):
        if self._thread is None:
            self._thread = threading.Thread(target=self._loop, daemon=True,
                                            name='joaqda-backup')
            self._thread.start()

    def stop(self):
        self._stop.set()


PENDING = '.restore-pending'


def stage_restore(path, passphrase, target_db):
    """Verify a backup and leave it ready to replace ``target_db`` at the
    next start of the app (the running app keeps the file open, so it cannot
    be swapped safely while it works). Returns the pending file's path."""
    meta, raw = _read(path, passphrase)
    pending = target_db + PENDING
    part = pending + '.part'
    with open(part, 'wb') as fp:
        fp.write(raw)
        fp.flush()
        os.fsync(fp.fileno())
    if not _check_sqlite(part):
        os.remove(part)
        raise BackupError("The backup holds a damaged database")
    os.replace(part, pending)
    return pending


def apply_pending(target_db):
    """Call before opening the database. Swaps in a staged restore and keeps
    the previous file as ``<db>.before-restore-<stamp>``. Returns that path,
    or None when nothing was pending."""
    pending = target_db + PENDING
    if not os.path.exists(pending):
        return None
    if not _check_sqlite(pending):
        os.remove(pending)
        return None
    safety = None
    if os.path.exists(target_db):
        safety = '%s.before-restore-%s' % (
            target_db, _now().strftime('%Y%m%dT%H%M%SZ'))
        shutil.copy2(target_db, safety)
    for ext in ('-wal', '-shm'):
        if os.path.exists(target_db + ext):
            os.remove(target_db + ext)
    os.replace(pending, target_db)
    return safety
