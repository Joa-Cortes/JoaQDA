"""HTTP API of the team features (personal <-> collaborative project)."""

import base64
import logging
import os

import sqlalchemy.engine.url

from .. import database
from .api import api_auth, PROM_REQUESTS
from .base import BaseHandler
from ..team import backup, crypto, package_io, peer, sync


logger = logging.getLogger(__name__)


def _status(db, project_id):
    row = db.query(database.models.SyncProject).get(project_id)
    if row is None:
        return {'enabled': False, 'member': '', 'uid': ''}
    return {'enabled': True, 'member': row.member, 'uid': row.uid}


class TeamStatus(BaseHandler):
    @api_auth
    @PROM_REQUESTS.sync('team_get')
    def get(self, project_id):
        project, _ = self.get_project(project_id)
        return self.send_json(_status(self.db, project.id))

    @api_auth
    @PROM_REQUESTS.sync('team_enable')
    def post(self, project_id):
        """Turn teamwork on (or change the name shown to the team)."""
        project, privileges = self.get_project(project_id)
        if not privileges.can_edit_project_meta():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        obj = self.get_json()
        member = obj.get('member')
        if not isinstance(member, str) or not member.strip() \
                or len(member.strip()) > 60:
            return self.send_error_json(
                400, self.gettext("Write the name your teammates will see"))
        sync.init_project(self.db, project.id, member.strip())
        sync.reconcile(self.db, project.id)
        self.db.commit()
        return self.send_json(_status(self.db, project.id))

    @api_auth
    @PROM_REQUESTS.sync('team_disable')
    def delete(self, project_id):
        """Back to a personal project. The content is not touched."""
        project, privileges = self.get_project(project_id)
        if not privileges.can_edit_project_meta():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        models = database.models
        self.db.query(models.SyncMeta).filter_by(
            project_id=project.id).delete()
        self.db.query(models.SyncProject).filter_by(
            project_id=project.id).delete()
        self.db.commit()
        self.set_status(204)
        return self.finish()


# ------------------------------------------------------------ data folders

def _db_file(handler):
    url = handler.application.config['DATABASE']
    if isinstance(url, dict):
        url = url['url']
    if not url.startswith('sqlite:'):
        return None
    return sqlalchemy.engine.url.make_url(url).database


def _folder(handler, name):
    db_file = _db_file(handler)
    if not db_file:
        return None
    return os.path.join(os.path.dirname(os.path.abspath(db_file)), name)


def _passphrase(obj):
    value = obj.get('passphrase')
    if not isinstance(value, str) or len(value) < 8:
        raise ValueError("Use a passphrase of at least 8 characters")
    return value


# ---------------------------------------------------------------- backups

_SCHEDULERS = {}


def _backup_view(handler):
    folder = _folder(handler, 'team-backups')
    sched = _SCHEDULERS.get(_db_file(handler))
    return {
        'available': folder is not None,
        'auto': sched is not None,
        'interval': sched.interval if sched else None,
        'last_ok': sched.last_ok.isoformat() if sched and sched.last_ok
        else None,
        'last_error': sched.last_error if sched else None,
        'restore_pending': bool(
            _db_file(handler)
            and os.path.exists(_db_file(handler) + backup.PENDING)),
        'backups': [
            {'name': b['name'], 'when': b['when'].isoformat(),
             'size': b['size']}
            for b in (backup.list_backups(folder) if folder else [])
        ],
    }


class TeamBackups(BaseHandler):
    @api_auth
    @PROM_REQUESTS.sync('team_backups_get')
    def get(self, project_id):
        self.get_project(project_id)
        return self.send_json(_backup_view(self))

    @api_auth
    @PROM_REQUESTS.sync('team_backups_post')
    def post(self, project_id):
        """``action``: create | auto | stop | restore."""
        project, privileges = self.get_project(project_id)
        if not privileges.can_edit_project_meta():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        db_file = _db_file(self)
        folder = _folder(self, 'team-backups')
        if not db_file:
            return self.send_error_json(
                400, self.gettext("Backups are only available in the "
                                  "desktop version"))
        obj = self.get_json()
        action = obj.get('action')
        try:
            if action == 'create':
                backup.create_backup(db_file, folder, _passphrase(obj))
                backup.prune(folder)
            elif action == 'auto':
                pw = _passphrase(obj)
                minutes = obj.get('minutes', 60)
                if not isinstance(minutes, int) or not 5 <= minutes <= 1440:
                    raise ValueError("Interval must be 5-1440 minutes")
                old = _SCHEDULERS.pop(db_file, None)
                if old:
                    old.stop()
                sched = backup.Scheduler(db_file, folder, pw,
                                         interval=minutes * 60)
                _SCHEDULERS[db_file] = sched
                sched.run_once()   # fail now, not silently later
                if sched.last_error:
                    _SCHEDULERS.pop(db_file, None)
                    raise ValueError(sched.last_error)
                sched.start()
            elif action == 'stop':
                old = _SCHEDULERS.pop(db_file, None)
                if old:
                    old.stop()
            elif action == 'restore':
                name = obj.get('name')
                match = [b for b in backup.list_backups(folder)
                         if b['name'] == name]
                if not match:
                    raise ValueError("Unknown backup")
                backup.stage_restore(match[0]['path'], _passphrase(obj),
                                     db_file)
            else:
                raise ValueError("Unknown action")
        except crypto.DecryptError:
            return self.send_error_json(
                400, self.gettext("Wrong passphrase or damaged backup"))
        except (ValueError, backup.BackupError) as e:
            return self.send_error_json(400, str(e))
        return self.send_json(_backup_view(self))


# ----------------------------------------------------- keys and packages

def _keys_path(handler, uid):
    folder = _folder(handler, 'team')
    return os.path.join(folder, uid + '.keys') if folder else None


class TeamKeys(BaseHandler):
    """Team key management. ``action``: create | invite | join | status."""

    @api_auth
    @PROM_REQUESTS.sync('team_keys')
    def post(self, project_id):
        project, privileges = self.get_project(project_id)
        if not privileges.can_edit_project_meta():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        sp = self.db.query(database.models.SyncProject).get(project.id)
        if sp is None:
            return self.send_error_json(
                400, self.gettext("Turn on teamwork first"))
        path = _keys_path(self, sp.uid)
        if not path:
            return self.send_error_json(
                400, self.gettext("Only available in the desktop version"))
        obj = self.get_json()
        action = obj.get('action')
        try:
            if action == 'status':
                return self.send_json({'exists': os.path.exists(path)})
            pw = _passphrase(obj)
            if action == 'create':
                if os.path.exists(path):
                    raise ValueError("The team already has keys here")
                package_io.Keystore.create(sp.uid, sp.member).save(path, pw)
                return self.send_json({'exists': True})
            if action == 'invite':
                ks = package_io.Keystore.load(path, pw)
                inv_pw = obj.get('invite_passphrase')
                if not isinstance(inv_pw, str) or len(inv_pw) < 8:
                    raise ValueError(
                        "Use an invitation passphrase of at least 8 "
                        "characters")
                blob = package_io.make_invitation(ks, inv_pw)
                return self.send_json(
                    {'file': base64.b64encode(blob).decode('ascii')})
            if action == 'join':
                blob = base64.b64decode(obj.get('file', ''))
                ks = package_io.accept_invitation(
                    blob, obj.get('invite_passphrase', ''), sp.member)
                if ks.project != sp.uid:
                    m = database.models
                    tags = [t.path for t in self.db.query(m.Tag).filter_by(
                        project_id=project.id)]
                    used = (
                        self.db.query(m.Document).filter_by(
                            project_id=project.id).count()
                        + self.db.query(m.Memo).filter_by(
                            project_id=project.id).count()
                        + len([t for t in tags if t != 'interesante']))
                    if used:
                        raise ValueError(
                            "This invitation is for another project, and "
                            "this one already has content. Join with an "
                            "empty collaborative project.")
                    sp.uid = ks.project   # adopt the team's project
                    self.db.commit()
                    path = _keys_path(self, sp.uid)
                ks.save(path, pw)
                return self.send_json({'exists': True})
            raise ValueError("Unknown action")
        except crypto.DecryptError:
            return self.send_error_json(
                400, self.gettext("Wrong passphrase"))
        except (ValueError, package_io.PackageError) as e:
            return self.send_error_json(400, str(e))


class TeamPackage(BaseHandler):
    """``action``: export | import. Packages travel as base64 text."""

    @api_auth
    @PROM_REQUESTS.sync('team_package')
    def post(self, project_id):
        project, privileges = self.get_project(project_id)
        if not privileges.can_edit_project_meta():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        sp = self.db.query(database.models.SyncProject).get(project.id)
        if sp is None:
            return self.send_error_json(
                400, self.gettext("Turn on teamwork first"))
        path = _keys_path(self, sp.uid)
        obj = self.get_json()
        try:
            pw = _passphrase(obj)
            ks = package_io.Keystore.load(path, pw)
            if obj.get('action') == 'export':
                pkg = sync.build_package(self.db, project.id)
                self.db.commit()
                blob = package_io.pack(pkg, ks)
                return self.send_json({
                    'file': base64.b64encode(blob).decode('ascii'),
                    'name': 'joaqda-%s-%s.jqpack' % (
                        sp.member.replace(' ', '_'),
                        sync.now_iso()[:10]),
                    'elements': len(pkg['entities'])})
            if obj.get('action') == 'import':
                blob = base64.b64decode(obj.get('file', ''))
                pkg, _who = package_io.unpack(blob, ks)
                # safety net before touching anything
                db_file = _db_file(self)
                if db_file:
                    backup.create_backup(
                        db_file, _folder(self, 'team-backups'), pw)
                report = sync.apply_package(self.db, project.id, pkg)
                self.db.commit()
                ks.save(path, pw)   # may have pinned a new member's key
                return self.send_json(dict(report))
            raise ValueError("Unknown action")
        except crypto.DecryptError:
            return self.send_error_json(
                400, self.gettext("Wrong passphrase"))
        except FileNotFoundError:
            return self.send_error_json(
                400, self.gettext("Create or join the team keys first"))
        except (ValueError, package_io.PackageError, sync.SyncError,
                backup.BackupError) as e:
            self.db.rollback()
            return self.send_error_json(400, str(e))


# -------------------------------------------------- live sync and presence

_SERVICES = {}


class TeamLive(BaseHandler):
    """Direct sync with teammates and who-is-doing-what.

    GET: state. POST ``action``: start | stop | add_peer | remove_peer |
    activity.
    """

    @api_auth
    @PROM_REQUESTS.sync('team_live_get')
    def get(self, project_id):
        project, _ = self.get_project(project_id)
        svc = _SERVICES.get(project.id)
        return self.send_json(svc.status() if svc else {
            'running': False, 'peers': [], 'presence': {}, 'feed': []})

    @api_auth
    @PROM_REQUESTS.sync('team_live_post')
    def post(self, project_id):
        project, privileges = self.get_project(project_id)
        obj = self.get_json()
        action = obj.get('action')
        svc = _SERVICES.get(project.id)
        if action == 'activity':        # any member, cheap, no persistence
            if svc:
                svc.set_activity(obj.get('doc', ''), obj.get('what', ''))
            return self.send_json({})
        if not privileges.can_edit_project_meta():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        sp = self.db.query(database.models.SyncProject).get(project.id)
        if sp is None:
            return self.send_error_json(
                400, self.gettext("Turn on teamwork first"))
        try:
            if action == 'start':
                pw = _passphrase(obj)
                port = obj.get('port', 8890)
                if not isinstance(port, int) or not 1024 <= port <= 65535:
                    raise ValueError("Port must be between 1024 and 65535")
                if svc:
                    svc.stop()
                ks = package_io.Keystore.load(_keys_path(self, sp.uid), pw)
                db_file = _db_file(self)
                svc = peer.PeerService(
                    self.application.DBSession, project.id, ks, sp.member,
                    port=port,
                    peers=[a for a in obj.get('peers', [])
                           if isinstance(a, str) and 3 < len(a) < 200],
                    db_file=db_file,
                    backup_dir=_folder(self, 'team-backups'),
                    backup_pass=pw if db_file else None)
                svc.start()
                _SERVICES[project.id] = svc
            elif action == 'stop':
                if svc:
                    svc.stop()
                    _SERVICES.pop(project.id, None)
                    svc = None
            elif action in ('add_peer', 'remove_peer'):
                if svc is None:
                    raise ValueError("Start the connection first")
                addr = obj.get('address', '').strip()
                if not 3 < len(addr) < 200:
                    raise ValueError("Write an address like 192.168.1.5:8890")
                if action == 'add_peer':
                    svc.peers.setdefault(
                        addr, {'ok': None, 'error': '', 'last': None})
                else:
                    svc.peers.pop(addr, None)
            else:
                raise ValueError("Unknown action")
        except FileNotFoundError:
            return self.send_error_json(
                400, self.gettext("Create or join the team keys first"))
        except crypto.DecryptError:
            return self.send_error_json(
                400, self.gettext("Wrong passphrase"))
        except OSError as e:
            return self.send_error_json(
                400, "Could not open the port: %s" % e)
        except (ValueError, package_io.PackageError) as e:
            return self.send_error_json(400, str(e))
        return self.send_json(svc.status() if svc else {
            'running': False, 'peers': [], 'presence': {}, 'feed': []})
