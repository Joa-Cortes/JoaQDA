"""Direct sync and live presence between team members, without a server.

Each member's app opens a second listener (``PeerService``) that speaks only
sealed and signed messages (see ``package_io``): anything that is not from
the team is rejected before it is read, and the rest of the app is never
reachable from the network. Peers are plain ``host:port`` addresses (same
network, VPN, or a forwarded port).

Every few seconds a member asks each peer ``/sync`` with its manifest and its
presence; the peer answers with what changed on its side and its own
presence. Both directions merge with ``sync.apply_package``, so the result is
the same as exchanging files, just continuous. All work runs on the app's own
IOLoop, one step at a time, like any other request.
"""

import hashlib
import json
import logging
import time

import tornado.httpclient
import tornado.httpserver
import tornado.ioloop
import tornado.web

from . import backup, package_io, sync

logger = logging.getLogger(__name__)

MAX_SKEW = 600           # seconds of clock difference tolerated
BACKUP_EVERY = 600       # at most one safety backup before a sync per 10 min
PRESENCE_TTL = 30        # seconds without news before someone shows as away


class PeerService:
    def __init__(self, db_factory, project_id, keystore, member, *,
                 port, peers=(), interval=6, db_file=None, backup_dir=None,
                 backup_pass=None):
        self.db_factory = db_factory
        self.project_id = project_id
        self.ks = keystore
        self.member = member
        self.port = port
        self.interval = interval
        self.peers = {p: {'ok': None, 'error': '', 'last': None}
                      for p in peers}
        self.presence = {}      # member -> {'doc','action','seen'}
        self.mine = {'doc': '', 'action': ''}
        self.feed = []          # newest first
        self.db_file = db_file
        self.backup_dir = backup_dir
        self.backup_pass = backup_pass
        self._last_backup = 0
        self._server = None
        self._timer = None
        self._busy = False
        self.clock = time.time

    # --------------------------------------------------------- messages
    def _wrap(self, **body):
        sp = None
        db = self.db_factory()
        try:
            sp = sync._project(db, self.project_id)
            base = {'format': sync.FORMAT, 'project': sp.uid,
                    'member': sp.member, 'ts': self.clock()}
        finally:
            db.close()
        base.update(body)
        return package_io.pack(base, self.ks)

    def _read(self, blob):
        msg, who = package_io.unpack(blob, self.ks)
        if abs(self.clock() - msg.get('ts', 0)) > MAX_SKEW:
            raise package_io.PackageError("Clock difference too large")
        return msg, who

    def _presence_view(self):
        now = self.clock()
        out = {}
        for who, p in self.presence.items():
            out[who] = dict(p, age=round(now - p['seen']),
                            online=(now - p['seen']) < PRESENCE_TTL)
        return out

    def _note_presence(self, who, info):
        if who == self.member or not isinstance(info, dict):
            return
        self.presence[who] = {
            'doc': str(info.get('doc', ''))[:200],
            'action': str(info.get('action', ''))[:60],
            'seen': self.clock()}

    def _log(self, text):
        self.feed.insert(0, {'when': self.clock(), 'text': text})
        del self.feed[50:]

    # ------------------------------------------------------ DB operations
    def _fingerprint(self):
        db = self.db_factory()
        try:
            m = sync.manifest(db, self.project_id)
            db.commit()
        finally:
            db.close()
        return m, hashlib.sha1(json.dumps(
            sorted((k, v) for k, v in m.items()),
            sort_keys=True).encode('utf-8')).hexdigest()

    def _diff_for(self, manifest):
        db = self.db_factory()
        try:
            pkg = sync.build_package(db, self.project_id, manifest)
            mine = sync.manifest(db, self.project_id)
            db.commit()
        finally:
            db.close()
        return pkg, mine

    def _receive(self, package, who):
        if not package or not package.get('entities'):
            return
        db = self.db_factory()
        try:
            self._apply(db, package, who)
        finally:
            db.close()

    def _apply(self, db, package, who):
        if not package.get('entities'):
            return None
        self._safety_backup()
        report = sync.apply_package(db, self.project_id, package)
        db.commit()
        self._describe(who, report)
        return report

    def _safety_backup(self):
        if not (self.db_file and self.backup_dir and self.backup_pass):
            return
        if self.clock() - self._last_backup < BACKUP_EVERY:
            return
        try:
            backup.create_backup(self.db_file, self.backup_dir,
                                 self.backup_pass)
            backup.prune(self.backup_dir)
            self._last_backup = self.clock()
        except Exception:
            logger.exception("Safety backup before sync failed")

    def _describe(self, who, report):
        parts = []
        for key, word in (('added', 'añadió'), ('updated', 'cambió'),
                          ('deleted', 'eliminó')):
            if report[key]:
                parts.append('%s %d' % (word, report[key]))
        if parts:
            self._log('%s %s' % (who, ', '.join(parts)))
        for c in report['conflicts']:
            self._log('Conflicto en %s «%s»: se quedó %s' % (
                c['kind'], c['label'],
                'la versión de ' + c['remote_author']
                if c['kept'] == 'remote' else 'la tuya'))

    # --------------------------------------------------------- listener
    def start(self):
        service = self

        class Base(tornado.web.RequestHandler):
            def post(self):
                try:
                    msg, who = service._read(self.request.body)
                    service._note_presence(who, msg.get('presence'))
                    reply = self.answer(msg, who)
                except (package_io.PackageError, sync.SyncError,
                        ValueError, KeyError) as e:
                    logger.info("Peer request refused: %s", e)
                    self.set_status(403)
                    return self.finish()
                self.set_header('Content-Type', 'application/octet-stream')
                self.finish(service._wrap(
                    presence=service.mine,
                    others={k: v for k, v in service.presence.items()
                            if k != who}, **reply))

        class Hello(Base):
            def answer(self, msg, who):
                _, h = service._fingerprint()
                return {'same': h == msg.get('hash')}

        class Diff(Base):
            def answer(self, msg, who):
                pkg, mine = service._diff_for(msg.get('manifest') or {})
                return {'package': pkg, 'manifest': mine}

        class Push(Base):
            def answer(self, msg, who):
                service._receive(msg.get('package'), who)
                return {'ok': True}

        app = tornado.web.Application([
            (r'/hello', Hello), (r'/diff', Diff), (r'/push', Push)])
        self._server = tornado.httpserver.HTTPServer(
            app, max_body_size=256 * 1024 * 1024)
        self._server.listen(self.port, address='0.0.0.0')
        self._timer = tornado.ioloop.PeriodicCallback(
            self._tick, self.interval * 1000)
        self._timer.start()
        tornado.ioloop.IOLoop.current().add_callback(self._tick)
        logger.info("Team sync listening on port %d", self.port)

    def stop(self):
        if self._timer:
            self._timer.stop()
        if self._server:
            self._server.stop()
        self._timer = self._server = None

    # ----------------------------------------------------------- client
    async def _tick(self):
        if self._busy:
            return
        self._busy = True
        try:
            for address in list(self.peers):
                await self._sync_with(address)
        finally:
            self._busy = False

    async def _ask(self, address, path, **body):
        resp = await tornado.httpclient.AsyncHTTPClient().fetch(
            'http://%s/%s' % (address, path), method='POST',
            body=self._wrap(presence=self.mine, **body),
            request_timeout=120, raise_error=False)
        if resp.code != 200:
            raise RuntimeError("HTTP %s" % resp.code)
        msg, who = self._read(resp.body)
        self._note_presence(who, msg.get('presence'))
        for name, info in (msg.get('others') or {}).items():
            known = self.presence.get(name)
            if known is None or known['seen'] < self.clock() - 10:
                self._note_presence(name, info)
        return msg, who

    async def _sync_with(self, address):
        st = self.peers[address]
        try:
            manifest, h = self._fingerprint()
            msg, who = await self._ask(address, 'hello', hash=h)
            if not msg.get('same'):
                msg, who = await self._ask(address, 'diff',
                                           manifest=manifest)
                self._receive(msg.get('package'), who)
                outgoing, _ = self._diff_for(msg.get('manifest') or {})
                if outgoing['entities']:
                    await self._ask(address, 'push', package=outgoing)
            st.update(ok=True, error='', last=self.clock())
        except Exception as e:
            logger.info("Sync with %s failed: %s", address, e)
            st.update(ok=False, error=str(e)[:120])

    # --------------------------------------------------------- local API
    def set_activity(self, doc, action):
        self.mine = {'doc': str(doc)[:200], 'action': str(action)[:60]}

    def status(self):
        return {
            'running': self._server is not None, 'port': self.port,
            'member': self.member,
            'peers': [dict(address=a, **s) for a, s in self.peers.items()],
            'presence': self._presence_view(),
            'feed': list(self.feed[:20]),
        }
