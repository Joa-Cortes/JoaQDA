"""Server side of the ribbon features (extras, media, import/export, merge).

* project "extras" (favourites, sets, logbook...) as a versioned JSON blob
* media documents (images, audio, video)
* table preview (CSV / Excel) used by the import wizards
* fetching a web page (the "Web Collector" import)
* project operations: save as, project from documents, merge, anonymized
  export and data archive
"""

import asyncio
import csv
import html as html_mod
import io
import ipaddress
import json
import logging
import os
import re
import socket
import sqlite3
import tempfile
import zipfile
from datetime import datetime, timezone
from urllib.parse import urljoin, urlsplit

import chardet
from sqlalchemy.orm import undefer
from tornado.httpclient import AsyncHTTPClient, HTTPClientError
from tornado.netutil import Resolver
from tornado.web import HTTPError, MissingArgumentError, authenticated

from ..exchange import convert
from .. import database
from .. import project_extras
from .. import validate
from .api import api_auth, PROM_REQUESTS
from .base import BaseHandler


logger = logging.getLogger(__name__)


class Extras(BaseHandler):
    @api_auth
    @PROM_REQUESTS.sync('extras_get')
    def get(self, project_id):
        project, _ = self.get_project(project_id)
        row = self.db.query(database.ProjectExtras).get(project.id)
        if row is None:
            return self.send_json({
                'version': 0, 'data': project_extras.blank(),
            })
        return self.send_json({
            'version': row.version, 'data': json.loads(row.data),
        })

    @api_auth
    @PROM_REQUESTS.sync('extras_put')
    def put(self, project_id):
        project, privileges = self.get_project(project_id)
        if not privileges.can_add_highlight():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        obj = self.get_json()
        try:
            data = project_extras.validate(obj.get('data'))
        except (ValueError, TypeError, KeyError, AttributeError) as e:
            return self.send_error_json(400, "Invalid data: %s" % e)

        row = self.db.query(database.ProjectExtras).get(project.id)
        current = row.version if row is not None else 0
        if obj.get('version') != current:
            self.set_status(409)
            return self.send_json({
                'error': "Conflict",
                'version': current,
                'data': (
                    json.loads(row.data) if row is not None
                    else project_extras.blank()
                ),
            })
        if row is None:
            row = database.ProjectExtras(project_id=project.id, version=1,
                                         data=json.dumps(data))
            self.db.add(row)
        else:
            row.version = current + 1
            row.data = json.dumps(data)
        self.db.commit()
        return self.send_json({'version': row.version})


MEDIA_TYPES = {
    '.png': ('image', 'image/png'),
    '.jpg': ('image', 'image/jpeg'),
    '.jpeg': ('image', 'image/jpeg'),
    '.gif': ('image', 'image/gif'),
    '.webp': ('image', 'image/webp'),
    '.bmp': ('image', 'image/bmp'),
    '.mp3': ('audio', 'audio/mpeg'),
    '.m4a': ('audio', 'audio/mp4'),
    '.aac': ('audio', 'audio/aac'),
    '.ogg': ('audio', 'audio/ogg'),
    '.oga': ('audio', 'audio/ogg'),
    '.wav': ('audio', 'audio/wav'),
    '.flac': ('audio', 'audio/flac'),
    '.mp4': ('video', 'video/mp4'),
    '.m4v': ('video', 'video/mp4'),
    '.webm': ('video', 'video/webm'),
    '.ogv': ('video', 'video/ogg'),
    '.mov': ('video', 'video/quicktime'),
}
MEDIA_LABELS = {'image': 'Imagen', 'audio': 'Audio', 'video': 'Video'}


class MediaIndex(BaseHandler):
    @api_auth
    @PROM_REQUESTS.sync('media_list')
    def get(self, project_id):
        project, _ = self.get_project(project_id)
        rows = (
            self.db.query(database.MediaFile.id,
                          database.MediaFile.document_id,
                          database.MediaFile.filename,
                          database.MediaFile.mimetype)
            .filter(database.MediaFile.project_id == project.id)
            .all()
        )
        return self.send_json({'media': [
            {'id': r.id, 'document_id': r.document_id,
             'filename': r.filename, 'mimetype': r.mimetype}
            for r in rows
        ]})


class Coders(BaseHandler):
    """Who coded each segment (needed for inter-coder agreement).

    Authors come from the team-work metadata; a segment without a record
    belongs to the current user (or to ``""`` in single-user projects).
    """
    @api_auth
    @PROM_REQUESTS.sync('coders')
    def get(self, project_id):
        project, _ = self.get_project(project_id)
        authors = {
            m.local_id: m.author
            for m in self.db.query(database.SyncMeta).filter(
                database.SyncMeta.project_id == project.id,
                database.SyncMeta.kind == 'highlight',
                database.SyncMeta.deleted.is_(False),
            ).all()
            if m.local_id is not None
        }
        rows = (
            self.db.query(database.Highlight)
            .join(database.Document,
                  database.Document.id == database.Highlight.document_id)
            .filter(database.Document.project_id == project.id)
            .all()
        )
        segments = [
            {'id': hl.id, 'document_id': hl.document_id,
             'start_offset': hl.start_offset, 'end_offset': hl.end_offset,
             'tags': sorted(t.id for t in hl.tags),
             'author': authors.get(hl.id, '')}
            for hl in rows
        ]
        return self.send_json({
            'coders': sorted({s['author'] for s in segments}),
            'segments': segments,
        })


class MediaAdd(BaseHandler):
    @api_auth
    @PROM_REQUESTS.sync('media_add')
    def post(self, project_id):
        project, privileges = self.get_project(project_id)
        if not privileges.can_add_document():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        try:
            file = self.request.files['file'][0]
        except (KeyError, IndexError):
            raise MissingArgumentError('file') from None
        try:
            filename = validate.fix_filename(file.filename)
            ext = os.path.splitext(filename)[1].lower()
            if ext not in MEDIA_TYPES:
                return self.send_error_json(
                    400, "Unsupported media file type",
                )
            kind, mimetype = MEDIA_TYPES[ext]
            name = self.get_body_argument('name', '') or filename[:50]
            validate.document_name(name)
            description = self.get_body_argument('description', '')
            validate.description(description)
            transcript = self.get_body_argument('transcript', '')
        except validate.InvalidFormat as e:
            return self.send_error_json(400, self.gettext(e.message))

        label = "[%s: %s]" % (MEDIA_LABELS[kind], filename)
        body = '<p>%s</p>' % html_mod.escape(label)
        if transcript.strip():
            body += convert._plain_text_to_html(transcript)
        body = convert.get_html_body(body)

        doc = database.Document(
            name=name, description=description, filename=filename,
            project=project,
            text_direction=database.TextDirection.LEFT_TO_RIGHT,
            contents=body,
        )
        self.db.add(doc)
        self.db.flush()
        self.db.add(database.MediaFile(
            project_id=project.id, document_id=doc.id,
            filename=filename, mimetype=mimetype, data=file.body,
        ))
        cmd = database.Command.document_add(self.current_user, doc)
        self.db.add(cmd)
        self.db.commit()
        self.db.refresh(cmd)
        self.application.notify_project(project.id, cmd)
        return self.send_json({'created': doc.id})


class MediaServe(BaseHandler):
    @authenticated
    def get(self, project_id, media_id):
        project, _ = self.get_project(project_id)
        try:
            media_id = int(media_id)
        except ValueError:
            raise HTTPError(404) from None
        media = (
            self.db.query(database.MediaFile)
            .options(undefer(database.MediaFile.data))
            .get(media_id)
        )
        if media is None or media.project_id != project.id:
            raise HTTPError(404)
        data = media.data
        total = len(data)
        self.set_header('Content-Type', media.mimetype)
        self.set_header('X-Content-Type-Options', 'nosniff')
        self.set_header('Content-Security-Policy', "sandbox")
        self.set_header('Cache-Control', 'private, max-age=3600')
        self.set_header('Accept-Ranges', 'bytes')
        rng = re.match(r'bytes=(\d*)-(\d*)$',
                       self.request.headers.get('Range', ''))
        if rng and (rng.group(1) or rng.group(2)):
            if rng.group(1):
                start = int(rng.group(1))
                end = int(rng.group(2)) if rng.group(2) else total - 1
            else:
                start = max(0, total - int(rng.group(2)))
                end = total - 1
            end = min(end, total - 1)
            if start > end:
                self.set_status(416)
                self.set_header('Content-Range', 'bytes */%d' % total)
                return self.finish()
            self.set_status(206)
            self.set_header('Content-Range',
                            'bytes %d-%d/%d' % (start, end, total))
            data = data[start:end + 1]
        self.set_header('Content-Length', str(len(data)))
        return self.finish(data)


MAX_ROWS = 5000
MAX_COLS = 100


def _cell(value):
    if value is None:
        return ''
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    if isinstance(value, datetime):
        return value.isoformat(sep=' ')
    return str(value)


def read_table(filename, body):
    """Parse a CSV/TSV/XLSX file into ``[{'name': ..., 'rows': [[...]]}]``."""
    ext = os.path.splitext(filename)[1].lower()
    sheets = []
    if ext in ('.xlsx', '.xlsm'):
        import openpyxl
        wb = openpyxl.load_workbook(io.BytesIO(body), read_only=True,
                                    data_only=True)
        for ws in wb.worksheets:
            rows = []
            for row in ws.iter_rows(values_only=True):
                rows.append([_cell(c) for c in row[:MAX_COLS]])
                if len(rows) >= MAX_ROWS:
                    break
            while rows and not any(rows[-1]):
                rows.pop()
            sheets.append({'name': ws.title, 'rows': rows})
    elif ext in ('.csv', '.tsv', '.txt'):
        charset = chardet.detect(body[:100000])['encoding'] or 'utf-8'
        try:
            text = body.decode(charset)
        except (LookupError, UnicodeDecodeError):
            text = body.decode('utf-8', errors='replace')
        text = text.lstrip('\ufeff')
        try:
            dialect = csv.Sniffer().sniff(text[:10000], ',;\t|')
        except csv.Error:
            dialect = csv.excel_tab if ext == '.tsv' else csv.excel
        rows = []
        for row in csv.reader(io.StringIO(text), dialect):
            rows.append(row[:MAX_COLS])
            if len(rows) >= MAX_ROWS:
                break
        sheets.append({'name': os.path.basename(filename), 'rows': rows})
    else:
        raise ValueError("Unsupported table format (use .xlsx, .csv or .tsv)")
    return sheets


class TablePreview(BaseHandler):
    @api_auth
    @PROM_REQUESTS.sync('table_preview')
    def post(self, project_id):
        project, privileges = self.get_project(project_id)
        if not privileges.can_add_document():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        try:
            file = self.request.files['file'][0]
        except (KeyError, IndexError):
            raise MissingArgumentError('file') from None
        try:
            sheets = read_table(file.filename, file.body)
        except ValueError as e:
            return self.send_error_json(400, str(e))
        except Exception as e:
            logger.warning("Can't read table %r: %s", file.filename, e)
            return self.send_error_json(400, "This file can't be read")
        return self.send_json({'sheets': sheets})


def _is_public_address(address):
    ip = ipaddress.ip_address(address)
    if getattr(ip, 'ipv4_mapped', None) is not None:
        ip = ip.ipv4_mapped
    return not (ip.is_private or ip.is_loopback or ip.is_link_local
                or ip.is_multicast or ip.is_reserved or ip.is_unspecified)


class _PublicOnlyResolver(Resolver.configurable_default()):
    """DNS resolver that refuses non-public addresses at connection time.

    _check_public_url() validates the name before the request, but the HTTP
    client resolves it again when it connects: a hostile DNS server could answer
    with a public address first and a private one second (DNS rebinding).
    Checking here closes that gap, since this is the answer actually used.
    """

    async def resolve(self, host, port, family=socket.AF_UNSPEC):
        addrs = await super().resolve(host, port, family)
        if not addrs or not all(_is_public_address(a[1][0]) for a in addrs):
            raise ValueError("This address is not allowed")
        return addrs


async def _check_public_url(url):
    parts = urlsplit(url)
    if parts.scheme not in ('http', 'https') or not parts.hostname:
        raise ValueError("Only http and https addresses are allowed")
    port = parts.port or (443 if parts.scheme == 'https' else 80)
    if port not in (80, 443, 8080, 8443):
        raise ValueError("This port is not allowed")
    loop = asyncio.get_event_loop()
    try:
        infos = await loop.getaddrinfo(parts.hostname, port,
                                       type=socket.SOCK_STREAM)
    except socket.gaierror:
        raise ValueError("Unknown host") from None
    if not infos or not all(_is_public_address(i[4][0]) for i in infos):
        raise ValueError("This address is not allowed")


class WebFetch(BaseHandler):
    @api_auth
    @PROM_REQUESTS.async_('web_fetch')
    async def post(self, project_id):
        project, privileges = self.get_project(project_id)
        if not privileges.can_add_document():
            return await self.send_error_json(
                403, self.gettext("Unauthorized"),
            )
        obj = self.get_json()
        url = obj.get('url', '')
        if not isinstance(url, str) or len(url) > 2000:
            return await self.send_error_json(400, "Invalid address")
        self.close_db_connection()

        client = AsyncHTTPClient(force_instance=True,
                                 resolver=_PublicOnlyResolver())
        try:
            for _ in range(5):
                await _check_public_url(url)
                response = await client.fetch(
                    url, follow_redirects=False, request_timeout=20,
                    max_body_size=5 * 1024 * 1024,
                    headers={'User-Agent': 'JoaQDA web collector'},
                    raise_error=False,
                )
                if response.code in (301, 302, 303, 307, 308):
                    url = urljoin(url, response.headers.get('Location', ''))
                    continue
                break
            else:
                return await self.send_error_json(400, "Too many redirects")
        except ValueError as e:
            return await self.send_error_json(400, str(e))
        except HTTPClientError as e:
            return await self.send_error_json(400, "Fetch failed: %s" % e)
        except Exception as e:
            logger.warning("Web fetch failed for %r: %s", url, e)
            return await self.send_error_json(400, "Fetch failed")
        finally:
            client.close()
        if response.code != 200:
            return await self.send_error_json(
                400, "The server answered with status %d" % response.code,
            )
        body = response.body
        charset = chardet.detect(body[:100000])['encoding'] or 'utf-8'
        try:
            text = body.decode(charset)
        except (LookupError, UnicodeDecodeError):
            text = body.decode('utf-8', errors='replace')
        match = re.search(r'<title[^>]*>(.*?)</title>', text, re.I | re.S)
        title = html_mod.unescape(match.group(1)).strip() if match else url
        return await self.send_json({
            'title': title[:200],
            'url': url,
            'html': convert.get_html_body(text),
        })


def _safe_name(name):
    name = re.sub(r'[^\w.-]+', '_', name, flags=re.UNICODE).strip('_')
    return name[:60] or 'proyecto'


def _export_to_sqlite(src_db, project_id, filename, document_ids=None):
    """Write one project to a new SQLite file (same as the regular export)."""
    dest_db = database.connect('sqlite:///%s' % filename)()
    dest_db.add(database.User(login='admin'))
    dest_db.commit()
    database.copy_project(src_db, dest_db, project_id, 'admin',
                          document_ids=document_ids)
    dest_db.commit()
    dest_db.close()


def _import_from_sqlite(filename, dest_db, user_login, src_project_id=None):
    src_db = database.connect('sqlite:///%s' % filename, external=True)()
    try:
        if src_project_id is None:
            row = src_db.execute(
                database.Project.__table__.select()
                .order_by(database.Project.id)
            ).fetchone()
            src_project_id = row['id']
        return database.copy_project(
            src_db, dest_db, src_project_id, user_login,
        )
    finally:
        src_db.close()


class ProjectSaveAs(BaseHandler):
    """Duplicate the project, or create one from some of its documents."""

    @api_auth
    @PROM_REQUESTS.async_('project_save_as')
    async def post(self, project_id):
        project, privileges = self.get_project(project_id)
        obj = self.get_json()
        try:
            name = obj.get('name') or ("%s (copia)" % project.name)
            validate.project_name(name)
        except validate.InvalidFormat as e:
            return await self.send_error_json(400, self.gettext(e.message))
        document_ids = obj.get('documents')
        if document_ids is not None:
            if (
                not isinstance(document_ids, list)
                or not document_ids
                or not all(isinstance(i, int) for i in document_ids)
            ):
                return await self.send_error_json(400, "Invalid documents")

        with tempfile.TemporaryDirectory(prefix='taguette_copy_') as tmp_dir:
            filename = os.path.join(tmp_dir, 'db.sqlite3')
            _export_to_sqlite(self.db, project.id, filename, document_ids)
            new_id = _import_from_sqlite(filename, self.db,
                                         self.current_user)
        self.db.query(database.Project).get(new_id).name = name
        self.db.add(database.Command.project_import(self.current_user, new_id))
        self.db.commit()
        return await self.send_json({'project_id': new_id})


class ProjectMerge(BaseHandler):
    """Merge another JoaQDA project file into this project."""

    @api_auth
    @PROM_REQUESTS.async_('project_merge')
    async def post(self, project_id):
        project, privileges = self.get_project(project_id)
        if not (privileges.can_add_document() and privileges.can_add_tag()):
            return await self.send_error_json(
                403, self.gettext("Unauthorized"),
            )
        try:
            file = self.request.files['file'][0]
        except (KeyError, IndexError):
            raise MissingArgumentError('file') from None
        limit_mb = self.application.config.get('MAX_PROJECT_FILE_MB', 500)
        if len(file.body) > limit_mb * 1024 * 1024:
            return await self.send_error_json(
                413, self.gettext("This file is too large"),
            )
        src_project = self.get_body_argument('project_id', None)

        with tempfile.TemporaryDirectory(prefix='taguette_merge_') as tmp_dir:
            filename = os.path.join(tmp_dir, 'db.sqlite3')
            with open(filename, 'wb') as fp:
                fp.write(file.body)
            try:
                src_db = database.connect(
                    'sqlite:///%s' % filename, external=True,
                )()
                projects = [
                    {'id': r['id'], 'name': r['name']}
                    for r in src_db.execute(
                        database.Project.__table__.select()
                    )
                ]
                src_db.close()
            except Exception as e:
                logger.warning("Can't open project file to merge: %s", e)
                return await self.send_error_json(
                    400, self.gettext("This is not a JoaQDA project file"),
                )
            if not projects:
                return await self.send_error_json(
                    400, self.gettext("This is not a JoaQDA project file"),
                )
            if src_project is None:
                if len(projects) > 1:
                    return await self.send_json({'projects': projects})
                src_project = projects[0]['id']
            else:
                try:
                    src_project = int(src_project)
                except ValueError:
                    return await self.send_error_json(400, "Invalid project")
            tmp_id = _import_from_sqlite(filename, self.db,
                                         self.current_user, src_project)

        summary = self._merge(project.id, tmp_id)
        self.db.commit()
        return await self.send_json(summary)

    def _merge(self, target_id, tmp_id):
        db = self.db
        D = database.Document.__table__
        T = database.Tag.__table__
        M = database.Memo.__table__
        F = database.MediaFile.__table__
        HT = database.highlight_tags

        existing = {
            row.path: row.id
            for row in db.query(database.Tag.path, database.Tag.id)
            .filter(database.Tag.project_id == target_id)
        }
        new_tags = merged_tags = 0
        for row in db.execute(T.select().where(T.c.project_id == tmp_id)):
            dest_id = existing.get(row['path'])
            if dest_id is None:
                db.execute(T.update().where(T.c.id == row['id'])
                           .values(project_id=target_id))
                new_tags += 1
            else:
                db.execute(HT.update().where(HT.c.tag_id == row['id'])
                           .values(tag_id=dest_id))
                db.execute(M.update().where(M.c.tag_id == row['id'])
                           .values(tag_id=dest_id))
                db.execute(T.delete().where(T.c.id == row['id']))
                merged_tags += 1

        n_docs = len(db.execute(
            D.select().where(D.c.project_id == tmp_id)
        ).fetchall())
        n_memos = len(db.execute(
            M.select().where(M.c.project_id == tmp_id)
        ).fetchall())
        for table in (D, M, F):
            db.execute(table.update().where(table.c.project_id == tmp_id)
                       .values(project_id=target_id))

        for table in (database.Command.__table__,
                      database.ProjectMember.__table__,
                      database.ProjectExtras.__table__):
            db.execute(table.delete().where(table.c.project_id == tmp_id))
        db.execute(database.Project.__table__.delete()
                   .where(database.Project.id == tmp_id))
        db.expire_all()
        return {
            'documents': n_docs, 'memos': n_memos,
            'tags_new': new_tags, 'tags_merged': merged_tags,
        }


class ExportAnonymized(BaseHandler):
    """Project file without people: no authors, history or file names."""

    @authenticated
    async def get(self, project_id):
        project, _ = self.get_project(project_id)
        export_name = '%s_%s_anonimo.sqlite3' % (
            datetime.now(timezone.utc).strftime('%Y-%m-%d'),
            _safe_name(project.name),
        )
        with tempfile.TemporaryDirectory(prefix='taguette_anon_') as tmp_dir:
            filename = os.path.join(tmp_dir, 'db.sqlite3')
            _export_to_sqlite(self.db, project.id, filename)
            self.close_db_connection()

            conn = sqlite3.connect(filename)
            try:
                conn.execute("PRAGMA foreign_keys=ON")
                conn.execute("UPDATE memos SET user_login = 'Usuario'")
                conn.execute("UPDATE documents "
                             "SET filename = 'documento-' || id")
                conn.execute("DELETE FROM commands")
                row = conn.execute(
                    "SELECT project_id, data FROM project_extras"
                ).fetchone()
                if row is not None:
                    data = project_extras.anonymize(json.loads(row[1]))
                    conn.execute(
                        "UPDATE project_extras SET data = ? "
                        "WHERE project_id = ?",
                        (json.dumps(data), row[0]),
                    )
                conn.commit()
                conn.execute("VACUUM")
            finally:
                conn.close()

            self.set_header('Content-Type', 'application/vnd.sqlite3')
            self.set_header('Content-Disposition',
                            'attachment; filename="%s"' % export_name)
            with open(filename, 'rb') as fp:
                await self.finish(fp.read())


class ExportArchive(BaseHandler):
    """Everything in open formats: HTML, CSV and Markdown, plus the project."""

    @authenticated
    async def get(self, project_id):
        project, _ = self.get_project(project_id)
        export_name = '%s_%s_archivo.zip' % (
            datetime.now(timezone.utc).strftime('%Y-%m-%d'),
            _safe_name(project.name),
        )
        db = self.db
        documents = (
            db.query(database.Document)
            .options(undefer(database.Document.contents))
            .filter(database.Document.project_id == project.id)
            .order_by(database.Document.id).all()
        )
        tags = (
            db.query(database.Tag)
            .filter(database.Tag.project_id == project.id)
            .order_by(database.Tag.path).all()
        )
        memos = (
            db.query(database.Memo)
            .filter(database.Memo.project_id == project.id)
            .order_by(database.Memo.id).all()
        )
        doc_names = {d.id: d.name for d in documents}
        tag_paths = {t.id: t.path for t in tags}

        out = io.BytesIO()
        with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
            z.writestr('LEEME.txt', (
                "Archivo de datos del proyecto \"%s\"\n"
                "Generado el %s\n\n"
                "documentos/  textos en HTML\n"
                "codigos.csv  sistema de códigos\n"
                "segmentos.csv  segmentos codificados\n"
                "memos/       memos en Markdown\n"
                "proyecto.sqlite3  copia completa para reimportar\n"
            ) % (project.name, datetime.now(timezone.utc).isoformat()))

            for d in documents:
                z.writestr(
                    'documentos/%d-%s.html' % (d.id, _safe_name(d.name)),
                    '<!DOCTYPE html><html><head><meta charset="utf-8">'
                    '<title>%s</title></head><body>%s</body></html>'
                    % (html_mod.escape(d.name), d.contents),
                )

            buf = io.StringIO()
            w = csv.writer(buf)
            w.writerow(['codigo', 'descripcion', 'segmentos'])
            for t in tags:
                w.writerow([t.path, t.description, t.highlights_count])
            z.writestr('codigos.csv', buf.getvalue())

            buf = io.StringIO()
            w = csv.writer(buf)
            w.writerow(['documento', 'codigos', 'inicio', 'fin', 'texto'])
            highlights = (
                db.query(database.Highlight)
                .filter(database.Highlight.document_id.in_(list(doc_names)))
                .order_by(database.Highlight.document_id,
                          database.Highlight.start_offset).all()
            ) if doc_names else []
            for h in highlights:
                w.writerow([
                    doc_names[h.document_id],
                    '; '.join(sorted(tag_paths.get(t.id, '') for t in h.tags)),
                    h.start_offset, h.end_offset,
                    convert.html_to_plaintext(h.snippet).strip(),
                ])
            z.writestr('segmentos.csv', buf.getvalue())

            for m in memos:
                link = ''
                if m.document_id in doc_names:
                    link = 'Documento: %s\n' % doc_names[m.document_id]
                elif m.tag_id in tag_paths:
                    link = 'Código: %s\n' % tag_paths[m.tag_id]
                z.writestr(
                    'memos/%d-%s.md' % (m.id, _safe_name(m.title)),
                    '# %s\n\n%sAutor: %s\nActualizado: %s\n\n%s\n' % (
                        m.title, link, m.user_login, m.updated, m.content,
                    ),
                )

            with tempfile.TemporaryDirectory(
                prefix='taguette_archive_',
            ) as tmp_dir:
                filename = os.path.join(tmp_dir, 'db.sqlite3')
                _export_to_sqlite(db, project.id, filename)
                z.write(filename, 'proyecto.sqlite3')

        self.close_db_connection()
        self.set_header('Content-Type', 'application/zip')
        self.set_header('Content-Disposition',
                        'attachment; filename="%s"' % export_name)
        await self.finish(out.getvalue())
