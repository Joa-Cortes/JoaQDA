import alembic.util.exc
import asyncio
from datetime import datetime, timezone
import bs4
import functools
import json
import logging
import math
import os
import prometheus_client
import re
import sqlalchemy
from sqlalchemy import and_
from sqlalchemy.exc import IntegrityError, DatabaseError, NoSuchTableError
from sqlalchemy.orm import aliased, defer, joinedload
import tempfile
import unicodedata
from tornado.concurrent import Future
import tornado.log
from tornado.web import MissingArgumentError, HTTPError
from urllib.parse import unquote

from .. import exact_version
from ..exchange import convert
from .. import database
from .. import extract
from .. import validate
from .base import BaseHandler, PromMeasureRequest


logger = logging.getLogger(__name__)


def _f_memo(message):
    return message


PROM_POLLING_CLIENTS = prometheus_client.Gauge(
    'polling_clients',
    "Number of current polling clients",
)

PROM_REQUESTS = PromMeasureRequest(
    count=prometheus_client.Counter(
        'api_total',
        "API requests",
        ['name'],
    ),
    time=prometheus_client.Histogram(
        'api_seconds',
        "API request time",
        ['name'],
    ),
)


def api_auth(method):
    @functools.wraps(method)
    def wrapper(self, *args, **kwargs):
        if not self.current_user:
            return self.send_error_json(403, self.gettext("Not logged in"))
        return method(self, *args, **kwargs)

    return wrapper


class CheckUser(BaseHandler):
    @api_auth
    @PROM_REQUESTS.sync('check_user')
    def post(self):
        if not self.application.config['MULTIUSER']:
            raise HTTPError(404)
        login = self.get_json()['login']
        try:
            login = validate.fix_user_login(login)
        except validate.InvalidFormat:
            pass
        else:
            user = self.db.query(database.User).get(login)
            if user is not None and not user.disabled:
                return self.send_json({'exists': True})
        return self.send_json({'exists': False})


class ProjectMeta(BaseHandler):
    @api_auth
    @PROM_REQUESTS.sync('project_meta')
    def post(self, project_id):
        project, privileges = self.get_project(project_id)
        if not privileges.can_edit_project_meta():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        try:
            obj = self.get_json()
            validate.project_name(obj['name'])
            project.name = obj['name']
            validate.description(obj['description'])
            project.description = obj['description']
            logger.info("Updated project: %r %r",
                        project.name, project.description)
            cmd = database.Command.project_meta(
                self.current_user,
                project.id,
                obj['name'],
                obj['description'],
            )
            self.db.add(cmd)
            self.db.commit()
            self.db.refresh(cmd)
            self.application.notify_project(project.id, cmd)
            return self.send_json({})
        except validate.InvalidFormat as e:
            logger.info("Error validating ProjectMeta: %r", e)
            return self.send_error_json(400, self.gettext(e.message))


class DocumentAdd(BaseHandler):
    @api_auth
    @PROM_REQUESTS.async_('document_add')
    async def post(self, project_id):
        project, privileges = self.get_project(project_id)
        if not privileges.can_add_document():
            return await self.send_error_json(403, self.gettext(
                "Unauthorized",
            ))
        try:
            name = self.get_body_argument('name')
            validate.document_name(name)
            description = self.get_body_argument('description')
            validate.description(description)
            try:
                file = self.request.files['file'][0]
            except (KeyError, IndexError):
                raise MissingArgumentError('file') from None
            content_type = file.content_type
            filename = validate.fix_filename(unquote(file.filename))
            direction = self.get_body_argument('text_direction',
                                               'LEFT_TO_RIGHT')
            try:
                direction = database.TextDirection[direction]
            except KeyError:
                return await self.send_error_json(
                    400,
                    "Invalid text direction",
                )

            self.close_db_connection()

            try:
                body, page_media = await convert.to_html_with_media(
                    file.body, content_type, filename,
                    self.application.config,
                )
            except convert.ConversionError as err:
                logger.warning(
                    "Error converting document %r %s: %s",
                    filename, content_type, err,
                )
                return await self.send_error_json(400, str(err))
            except asyncio.CancelledError:
                raise
            except Exception:
                logger.exception(
                    "Unexpected error converting document %r %s",
                    filename, content_type,
                )
                return await self.send_error_json(
                    400,
                    "Unexpected error reading this file. Try saving it as "
                    ".docx, .html or .txt and importing it again.",
                )
            else:
                doc = database.Document(
                    name=name,
                    description=description,
                    filename=filename,
                    project=project,
                    text_direction=direction,
                    contents=body,
                )
                self.db.add(doc)
                self.db.flush()
                for media_name, media_type, media_data in page_media:
                    self.db.add(database.MediaFile(
                        project_id=project.id, document_id=doc.id,
                        filename=media_name, mimetype=media_type,
                        data=media_data,
                    ))
                cmd = database.Command.document_add(
                    self.current_user,
                    doc,
                )
                self.db.add(cmd)
                logger.info("Document added to project %r: %r %r (%d bytes)",
                            project.id, doc.id, doc.name, len(doc.contents))
                self.db.commit()
                self.db.refresh(cmd)
                self.application.notify_project(project.id, cmd)
                return await self.send_json({'created': doc.id})
        except validate.InvalidFormat as e:
            logger.info("Error validating DocumentAdd: %r", e)
            return await self.send_error_json(400, self.gettext(e.message))


class Document(BaseHandler):
    @api_auth
    @PROM_REQUESTS.sync('document_info')
    def get(self, project_id, document_id):
        document, _ = self.get_document(project_id, document_id)

        highlights = (
            self.db.query(database.Highlight)
            .options(defer('snippet'))
            .filter(database.Highlight.document_id == document.id)
            .order_by(database.Highlight.start_offset)
            .options(joinedload(database.Highlight.tags))
            .options(defer('tags.highlights_count'))
        ).all()
        return self.send_json({
            'text_direction': document.text_direction.name,
            'highlights': [
                {'id': hl.id,
                 'start_offset': hl.start_offset,
                 'end_offset': hl.end_offset,
                 'tags': [t.id for t in hl.tags]}
                for hl in highlights
            ],
        })

    @api_auth
    @PROM_REQUESTS.sync('document_update')
    def post(self, project_id, document_id):
        document, privileges = self.get_document(project_id, document_id)
        if not privileges.can_edit_document():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        try:
            obj = self.get_json()
            if obj:
                if 'name' in obj:
                    validate.document_name(obj['name'])
                    document.name = obj['name']
                if 'description' in obj:
                    validate.description(obj['description'])
                    document.description = obj['description']
                if 'text_direction' in obj:
                    direction = obj['text_direction']
                    try:
                        direction = database.TextDirection[direction]
                    except KeyError:
                        return self.send_error_json(
                            400,
                            "Invalid text direction",
                        )
                    document.text_direction = direction
                cmd = database.Command.document_add(
                    self.current_user,
                    document,
                )
                self.db.add(cmd)
                self.db.commit()
                self.db.refresh(cmd)
                self.application.notify_project(document.project_id, cmd)

            return self.send_json({'id': document.id})
        except validate.InvalidFormat as e:
            logger.info("Error validating DocumentUpdate: %r", e)
            return self.send_error_json(400, self.gettext(e.message))

    @api_auth
    @PROM_REQUESTS.sync('document_delete')
    def delete(self, project_id, document_id):
        document, privileges = self.get_document(project_id, document_id)
        if not privileges.can_delete_document():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        self.db.delete(document)
        cmd = database.Command.document_delete(
            self.current_user,
            document,
        )
        self.db.add(cmd)
        self.db.commit()
        self.db.refresh(cmd)
        self.application.notify_project(document.project_id, cmd)

        self.set_status(204)
        return self.finish()


class DocumentContents(BaseHandler):
    @api_auth
    @PROM_REQUESTS.sync('document_contents')
    def get(self, project_id, document_id):
        version = 1

        if self.application.config['MULTIUSER']:
            self.set_header(
                'Cache-Control',
                'private,max-age=31536000,immutable',
            )

            try:
                document_id = int(document_id)
            except ValueError:
                raise HTTPError(404) from None
            self.set_header('Etag', '"doc-%d-%d"' % (document_id, version))

            if self.check_etag_header():
                self.set_status(304)
                self.set_header(
                    'Content-Type',
                    'application/json; charset=utf-8',
                )
                return self.finish()

        document, _ = self.get_document(project_id, document_id, True)
        return self.send_json({
            'contents': [
                {'offset': 0, 'contents': document.contents},
            ],
        })


class TagAdd(BaseHandler):
    @api_auth
    @PROM_REQUESTS.sync('tag_add')
    def post(self, project_id):
        project, privileges = self.get_project(project_id)
        if not privileges.can_add_tag():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        try:
            obj = self.get_json()
            validate.tag_path(obj['path'])
            validate.description(obj['description'])
            tag = database.Tag(project=project,
                               path=obj['path'],
                               description=obj['description'])
            try:
                self.db.add(tag)
                self.db.flush()
            except IntegrityError:
                self.db.rollback()
                return self.send_error_json(409, "Conflict")
            cmd = database.Command.tag_add(
                self.current_user,
                tag,
            )
            self.db.add(cmd)
            self.db.commit()
            self.db.refresh(cmd)
            self.application.notify_project(project.id, cmd)

            return self.send_json({'id': tag.id})
        except validate.InvalidFormat as e:
            logger.info("Error validating TagAdd: %r", e)
            return self.send_error_json(400, self.gettext(e.message))


class TagUpdate(BaseHandler):
    @api_auth
    @PROM_REQUESTS.sync('tag_update')
    def post(self, project_id, tag_id):
        project, privileges = self.get_project(project_id)
        if not privileges.can_update_tag():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        try:
            obj = self.get_json()
            tag = self.db.query(database.Tag).get(int(tag_id))
            if tag is None or tag.project_id != project.id:
                return self.send_error_json(404, self.gettext("No such tag"))
            if obj:
                if 'path' in obj:
                    validate.tag_path(obj['path'])
                    tag.path = obj['path']
                if 'description' in obj:
                    validate.description(obj['description'])
                    tag.description = obj['description']
                cmd = database.Command.tag_add(
                    self.current_user,
                    tag,
                )
                try:
                    self.db.add(cmd)
                    self.db.commit()
                except IntegrityError:
                    self.db.rollback()
                    return self.send_error_json(409, "Conflict")
                self.db.refresh(cmd)
                self.application.notify_project(project.id, cmd)

            return self.send_json({'id': tag.id})
        except validate.InvalidFormat as e:
            logger.info("Error validating TagUpdate: %r", e)
            return self.send_error_json(400, self.gettext(e.message))

    @api_auth
    @PROM_REQUESTS.sync('tag_delete')
    def delete(self, project_id, tag_id):
        project, privileges = self.get_project(project_id)
        if not privileges.can_delete_tag():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        tag = self.db.query(database.Tag).get(int(tag_id))
        if tag is None or tag.project_id != project.id:
            return self.send_error_json(404, self.gettext("No such tag"))
        self.db.delete(tag)
        cmd = database.Command.tag_delete(
            self.current_user,
            project.id,
            tag.id,
        )
        self.db.add(cmd)
        self.db.commit()
        self.db.refresh(cmd)
        self.application.notify_project(project.id, cmd)

        self.set_status(204)
        return self.finish()


class TagMerge(BaseHandler):
    @api_auth
    @PROM_REQUESTS.sync('tag_merge')
    def post(self, project_id):
        project, privileges = self.get_project(project_id)
        if not privileges.can_merge_tags():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        obj = self.get_json()
        tag_src = self.db.query(database.Tag).get(obj['src'])
        tag_dest = self.db.query(database.Tag).get(obj['dest'])
        if (
            tag_src is None
            or tag_src.project_id != project.id
            or tag_dest is None
            or tag_dest.project_id != project.id
        ):
            return self.send_error_json(404, self.gettext("No such tag"))

        highlights_in_dest = (
            self.db.query(database.highlight_tags.c.highlight_id)
            .filter(database.highlight_tags.c.tag_id == tag_dest.id)
        )
        self.db.execute(
            database.highlight_tags.delete(
                and_(
                    database.highlight_tags.c.tag_id == tag_src.id,
                    database.highlight_tags.c.highlight_id.in_(
                        highlights_in_dest
                    ),
                )
            )
        )
        self.db.execute(
            database.highlight_tags.update()
            .where(database.highlight_tags.c.tag_id == tag_src.id)
            .values(tag_id=tag_dest.id)
        )
        self.db.delete(tag_src)

        cmd = database.Command.tag_merge(
            self.current_user,
            project.id,
            tag_src.id,
            tag_dest.id,
        )
        self.db.add(cmd)
        self.db.commit()
        self.db.refresh(cmd)
        self.application.notify_project(project.id, cmd)

        return self.send_json({'id': tag_dest.id})


class HighlightAdd(BaseHandler):
    @api_auth
    @PROM_REQUESTS.sync('highlight_add')
    def post(self, project_id, document_id):
        document, privileges = self.get_document(project_id, document_id, True)
        if not privileges.can_add_highlight():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        obj = self.get_json()
        start, end = obj['start_offset'], obj['end_offset']
        new_tags = set(obj.get('tags', []))

        tags = (
            self.db.query(database.Tag)
            .filter(database.Tag.id.in_(new_tags))
            .filter(database.Tag.project_id == document.project_id)
            .all()
        )
        if set(tag.id for tag in tags) != new_tags:
            return self.send_error_json(400, self.gettext("No such tag"))

        snippet = extract.extract(document.contents, start, end)
        if all(c in '\r\n\t' for c in snippet):
            return self.send_error_json(400, self.gettext("Empty highlight"))

        hl = database.Highlight(document=document,
                                start_offset=start,
                                end_offset=end,
                                snippet=snippet)
        self.db.add(hl)
        self.db.flush()

        if new_tags:
            self.db.execute(
                database.highlight_tags.insert(),
                [
                    dict(
                        highlight_id=hl.id,
                        tag_id=tag,
                    )
                    for tag in sorted(new_tags)
                ],
            )
        cmd = database.Command.highlight_add(
            self.current_user,
            document,
            hl,
            sorted(new_tags),
        )
        cmd.tag_count_changes = {tag: 1 for tag in obj.get('tags')}
        self.db.add(cmd)
        self.db.commit()
        self.db.refresh(cmd)
        self.application.notify_project(document.project_id, cmd)

        return self.send_json({'id': hl.id})


class HighlightUpdate(BaseHandler):
    @api_auth
    @PROM_REQUESTS.sync('highlight_update')
    def post(self, project_id, document_id, highlight_id):
        document, privileges = self.get_document(project_id, document_id)
        if not privileges.can_add_highlight():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        obj = self.get_json()
        hl = self.db.query(database.Highlight).get(int(highlight_id))
        if hl is None or hl.document_id != document.id:
            return self.send_error_json(404, self.gettext("No such highlight"))
        if obj:
            if 'start_offset' in obj:
                hl.start_offset = obj['start_offset']
            if 'end_offset' in obj:
                hl.end_offset = obj['end_offset']
            if 'tags' in obj:
                old_tags = set(
                    row[0]
                    for row in self.db.query(database.highlight_tags.c.tag_id)
                    .filter(database.highlight_tags.c.highlight_id == hl.id)
                    .all()
                )
                new_tags = set(obj['tags'])

                tags = (
                    self.db.query(database.Tag)
                        .filter(database.Tag.id.in_(new_tags))
                        .filter(database.Tag.project_id == document.project_id)
                        .all()
                )
                if set(tag.id for tag in tags) != new_tags:
                    return self.send_error_json(
                        400,
                        self.gettext("No such tag"),
                    )

                self.db.execute(
                    database.highlight_tags.delete(
                        database.highlight_tags.c.highlight_id == hl.id
                    )
                )
                if new_tags:
                    self.db.execute(
                        database.highlight_tags.insert(),
                        [
                            dict(
                                highlight_id=hl.id,
                                tag_id=tag,
                            )
                            for tag in sorted(new_tags)
                        ],
                    )

                tag_count_changes = {}
                for tag in old_tags - new_tags:
                    tag_count_changes[tag] = -1
                for tag in new_tags - old_tags:
                    tag_count_changes[tag] = 1
            else:
                new_tags = set(
                    row[0]
                    for row in self.db.query(database.highlight_tags.c.tag_id)
                    .filter(database.highlight_tags.c.highlight_id == hl.id)
                    .all()
                )
                tag_count_changes = {}

            cmd = database.Command.highlight_add(
                self.current_user,
                document,
                hl,
                sorted(new_tags),
            )
            cmd.tag_count_changes = tag_count_changes
            self.db.add(cmd)
            self.db.commit()
            self.db.refresh(cmd)
            self.application.notify_project(document.project_id, cmd)

        return self.send_json({'id': hl.id})

    @api_auth
    @PROM_REQUESTS.sync('highlight_delete')
    def delete(self, project_id, document_id, highlight_id):
        document, privileges = self.get_document(project_id, document_id)
        if not privileges.can_delete_highlight():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        hl = self.db.query(database.Highlight).get(int(highlight_id))
        if hl is None or hl.document_id != document.id:
            return self.send_error_json(404, self.gettext("No such highlight"))
        old_tags = [
            row[0]
            for row in self.db.query(database.highlight_tags.c.tag_id)
            .filter(database.highlight_tags.c.highlight_id == hl.id)
            .all()
        ]
        self.db.delete(hl)
        cmd = database.Command.highlight_delete(
            self.current_user,
            document,
            hl.id,
        )
        cmd.tag_count_changes = {tag: -1 for tag in old_tags}
        self.db.add(cmd)
        self.db.commit()
        self.db.refresh(cmd)
        self.application.notify_project(document.project_id, cmd)

        self.set_status(204)
        return self.finish()


class Highlights(BaseHandler):
    PAGE_SIZE = 50

    @api_auth
    @PROM_REQUESTS.sync('highlights')
    def get(self, project_id, path):
        project, _ = self.get_project(project_id)
        page = self.get_query_argument('page', '1')
        try:
            page = int(page, 10) - 1
        except (ValueError, OverflowError):
            page = -1
        if page < 0:
            self.send_error_json(404, "Bad page number")

        document = aliased(database.Document)
        query = (
            self.db.query(database.Highlight, document.text_direction)
            .options(joinedload(database.Highlight.tags))
            .join(document, document.id == database.Highlight.document_id)
            .filter(document.project == project)
            .order_by(database.Highlight.document_id,
                      database.Highlight.start_offset)
        )

        def has_tag(prefix):
            tag = aliased(database.Tag)
            hltag = aliased(database.highlight_tags)
            return (
                sqlalchemy.exists()
                .where(hltag.c.highlight_id == database.Highlight.id)
                .where(hltag.c.tag_id == tag.id)
                .where(tag.project == project)
                .where(tag.path.startswith(prefix, autoescape=True))
            )

        if path:
            query = query.filter(has_tag(path))
        for prefix in self.get_query_arguments('and'):
            query = query.filter(has_tag(prefix))
        any_of = self.get_query_arguments('or')
        if any_of:
            query = query.filter(
                sqlalchemy.or_(*[has_tag(prefix) for prefix in any_of])
            )
        for prefix in self.get_query_arguments('not'):
            query = query.filter(~has_tag(prefix))

        doc_ids = []
        for value in self.get_query_arguments('doc'):
            try:
                doc_ids.append(int(value))
            except ValueError:
                pass
        if doc_ids:
            query = query.filter(database.Highlight.document_id.in_(doc_ids))

        total = query.count()
        highlights = (
            query
            .offset(page * self.PAGE_SIZE)
            .limit(self.PAGE_SIZE)
            .all()
        )

        return self.send_json({
            'highlights': [
                {
                    'id': hl.id,
                    'document_id': hl.document_id,
                    'content': hl.snippet,
                    'tags': [t.id for t in hl.tags],
                    'text_direction': direction.name,
                }
                for hl, direction in highlights
            ],
            'pages': math.ceil(total / self.PAGE_SIZE),
        })


class Search(BaseHandler):
    """Full-text search in the documents of a project."""
    MAX_RESULTS = 300
    CONTEXT = 70

    @staticmethod
    def _fold(text):
        out = []
        for ch in text:
            decomposed = unicodedata.normalize('NFD', ch)
            base = ''.join(c for c in decomposed
                           if not unicodedata.combining(c))
            out.append((base or ch).lower()[:1] or ch)
        return ''.join(out)

    @api_auth
    @PROM_REQUESTS.sync('search')
    def get(self, project_id):
        project, _ = self.get_project(project_id)
        query = self.get_query_argument('q', '').strip()
        if len(query) < 2:
            return self.send_json({'results': [], 'truncated': False})
        if len(query) > 200:
            return self.send_error_json(400, "Query too long")
        needle = self._fold(query)

        results = []
        truncated = False
        docs = (
            self.db.query(database.Document.id, database.Document.name,
                          database.Document.contents)
            .filter(database.Document.project_id == project.id)
            .order_by(database.Document.id)
        )
        for doc_id, doc_name, contents in docs:
            text = bs4.BeautifulSoup(contents, 'html.parser').get_text(' ')
            text = ' '.join(text.split())
            folded = self._fold(text)
            pos = folded.find(needle)
            while pos != -1:
                if len(results) >= self.MAX_RESULTS:
                    truncated = True
                    break
                a = max(0, pos - self.CONTEXT)
                b = min(len(text), pos + len(needle) + self.CONTEXT)
                results.append({
                    'document_id': doc_id,
                    'document_name': doc_name,
                    'before': ('…' if a > 0 else '') + text[a:pos],
                    'match': text[pos:pos + len(needle)],
                    'after': text[pos + len(needle):b] + ('…' if b < len(text) else ''),
                })
                pos = folded.find(needle, pos + len(needle))
            if truncated:
                break
        return self.send_json({'results': results, 'truncated': truncated})


def _memo_json(memo):
    return {
        'id': memo.id,
        'title': memo.title,
        'content': memo.content,
        'document_id': memo.document_id,
        'tag_id': memo.tag_id,
        'user': memo.user_login,
        'created': memo.created.isoformat() if memo.created else None,
        'updated': memo.updated.isoformat() if memo.updated else None,
    }


class Memos(BaseHandler):
    """List and create memos (free-form notes) of a project."""

    @api_auth
    @PROM_REQUESTS.sync('memos_list')
    def get(self, project_id):
        project, _ = self.get_project(project_id)
        memos = (
            self.db.query(database.Memo)
            .filter(database.Memo.project_id == project.id)
            .order_by(database.Memo.updated.desc(), database.Memo.id.desc())
            .all()
        )
        return self.send_json({'memos': [_memo_json(m) for m in memos]})

    def _check_links(self, project, obj):
        """Validate title/content/links; return (document_id, tag_id)."""
        title = obj.get('title', '')
        if not isinstance(title, str) or not title.strip():
            raise validate.InvalidFormat(_f_memo("Memo title cannot be empty"))
        if len(title) > 200:
            raise validate.InvalidFormat(_f_memo("Memo title is too long"))
        validate.description(obj.get('content', ''))
        document_id = obj.get('document_id')
        tag_id = obj.get('tag_id')
        if document_id is not None:
            ok = (
                self.db.query(database.Document.id)
                .filter(database.Document.id == document_id)
                .filter(database.Document.project_id == project.id)
                .first()
            )
            if ok is None:
                raise validate.InvalidFormat(_f_memo("No such document"))
        if tag_id is not None:
            ok = (
                self.db.query(database.Tag.id)
                .filter(database.Tag.id == tag_id)
                .filter(database.Tag.project_id == project.id)
                .first()
            )
            if ok is None:
                raise validate.InvalidFormat(_f_memo("No such tag"))
        return document_id, tag_id

    @api_auth
    @PROM_REQUESTS.sync('memo_add')
    def post(self, project_id):
        project, privileges = self.get_project(project_id)
        if not privileges.can_add_highlight():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        try:
            obj = self.get_json()
            document_id, tag_id = self._check_links(project, obj)
        except validate.InvalidFormat as e:
            return self.send_error_json(400, self.gettext(e.message))
        memo = database.Memo(
            project_id=project.id,
            document_id=document_id,
            tag_id=tag_id,
            user_login=self.current_user,
            title=obj['title'].strip(),
            content=obj.get('content', ''),
        )
        self.db.add(memo)
        self.db.commit()
        self.db.refresh(memo)
        return self.send_json(_memo_json(memo))


class MemoItem(BaseHandler):
    def _get_memo(self, project_id, memo_id):
        project, privileges = self.get_project(project_id)
        try:
            memo_id = int(memo_id)
        except ValueError:
            raise HTTPError(404) from None
        memo = self.db.query(database.Memo).get(memo_id)
        if memo is None or memo.project_id != project.id:
            raise HTTPError(404)
        return project, privileges, memo

    @api_auth
    @PROM_REQUESTS.sync('memo_update')
    def patch(self, project_id, memo_id):
        project, privileges, memo = self._get_memo(project_id, memo_id)
        if not privileges.can_add_highlight():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        obj = self.get_json()
        merged = {
            'title': memo.title, 'content': memo.content,
            'document_id': memo.document_id, 'tag_id': memo.tag_id,
        }
        merged.update({k: v for k, v in obj.items() if k in merged})
        try:
            document_id, tag_id = Memos._check_links(self, project, merged)
        except validate.InvalidFormat as e:
            return self.send_error_json(400, self.gettext(e.message))
        memo.title = merged['title'].strip()
        memo.content = merged['content']
        memo.document_id = document_id
        memo.tag_id = tag_id
        memo.updated = datetime.now(timezone.utc)
        self.db.commit()
        self.set_status(204)
        return self.finish()

    @api_auth
    @PROM_REQUESTS.sync('memo_delete')
    def delete(self, project_id, memo_id):
        project, privileges, memo = self._get_memo(project_id, memo_id)
        if not privileges.can_add_highlight():
            return self.send_error_json(403, self.gettext("Unauthorized"))
        self.db.delete(memo)
        self.db.commit()
        self.set_status(204)
        return self.finish()


STOPWORDS = frozenset("""
a al algo algunas algunos ante antes aquel aqui as asi aun aunque bien cada como
con contra cual cuando de del desde donde dos e el ella ellas ello ellos en entre
era eran es esa esas ese eso esos esta estaba estan estas este esto estos fue
fueron ha habia han hasta hay la las le les lo los mas me mi mis mucho muy
ni no nos nosotros o os otra otras otro otros para pero poco por porque que
quien se sea ser si sido sin sobre son su sus tambien tan te tiene tienen
todo todos tu tus un una uno unos y ya yo
the of and to in is it that for was on are as with his they at be this have
from or had by not but what all were we when your can said there use an each
which she do how their if will up other about out many then them these so
some her would make like him into time has look two more write go see no way
could people my than first been who its now find long down day did get come
made may part over new
""".split())


class Stats(BaseHandler):
    """Descriptive statistics for the coding of a project."""
    TOP_WORDS = 60

    @api_auth
    @PROM_REQUESTS.sync('stats')
    def get(self, project_id):
        project, _ = self.get_project(project_id)

        documents = {
            id_: name for id_, name in
            self.db.query(database.Document.id, database.Document.name)
            .filter(database.Document.project_id == project.id)
        }
        tags = {
            id_: path for id_, path in
            self.db.query(database.Tag.id, database.Tag.path)
            .filter(database.Tag.project_id == project.id)
        }

        hl_doc = {}
        hl_text = {}
        for hl_id, doc_id, snippet in (
            self.db.query(database.Highlight.id,
                          database.Highlight.document_id,
                          database.Highlight.snippet)
            .filter(database.Highlight.document_id.in_(list(documents)))
        ):
            hl_doc[hl_id] = doc_id
            hl_text[hl_id] = snippet
        hl_tags = {}
        if hl_doc and tags:
            for hl_id, tag_id in (
                self.db.query(database.highlight_tags.c.highlight_id,
                              database.highlight_tags.c.tag_id)
                .filter(database.highlight_tags.c.tag_id.in_(list(tags)))
            ):
                if hl_id in hl_doc:
                    hl_tags.setdefault(hl_id, set()).add(tag_id)

        tag_hl = {}
        tag_docs = {}
        for hl_id, tag_ids in hl_tags.items():
            for tag_id in tag_ids:
                tag_hl[tag_id] = tag_hl.get(tag_id, 0) + 1
                tag_docs.setdefault(tag_id, set()).add(hl_doc[hl_id])
        tag_stats = sorted(
            (
                {'id': tid, 'path': path, 'count': tag_hl.get(tid, 0),
                 'documents': len(tag_docs.get(tid, ()))}
                for tid, path in tags.items()
            ),
            key=lambda t: (-t['count'], t['path']),
        )

        pairs = {}
        for tag_ids in hl_tags.values():
            ordered = sorted(tag_ids)
            for i, a in enumerate(ordered):
                for b in ordered[i + 1:]:
                    pairs[(a, b)] = pairs.get((a, b), 0) + 1
        cooccurrence = sorted(
            ({'a': a, 'b': b, 'count': n} for (a, b), n in pairs.items()),
            key=lambda p: -p['count'],
        )

        per_doc = {}
        for doc_id in hl_doc.values():
            per_doc[doc_id] = per_doc.get(doc_id, 0) + 1
        doc_stats = [
            {'id': did, 'name': name, 'highlights': per_doc.get(did, 0)}
            for did, name in sorted(documents.items())
        ]

        counts = {}
        for hl_id in hl_tags:
            text = bs4.BeautifulSoup(hl_text[hl_id], 'html.parser').get_text(' ')
            for word in re.findall(r"[^\W\d_]{3,}", text.lower()):
                key = ''.join(
                    c for c in unicodedata.normalize('NFD', word)
                    if not unicodedata.combining(c)
                )
                if key in STOPWORDS:
                    continue
                entry = counts.setdefault(key, [0, {}])
                entry[0] += 1
                entry[1][word] = entry[1].get(word, 0) + 1
        words = sorted(counts.values(), key=lambda e: -e[0])[:self.TOP_WORDS]
        words = [[max(e[1], key=e[1].get), e[0]] for e in words]

        return self.send_json({
            'documents': len(documents),
            'tags': len(tags),
            'highlights': len(hl_doc),
            'coded_highlights': len(hl_tags),
            'tag_stats': tag_stats,
            'cooccurrence': cooccurrence[:200],
            'doc_stats': doc_stats,
            'words': words,
        })


class MembersUpdate(BaseHandler):
    @api_auth
    @PROM_REQUESTS.sync('members_update')
    def patch(self, project_id):
        if not self.application.config['MULTIUSER']:
            raise HTTPError(404)
        obj = self.get_json()
        project, privileges = self.get_project(project_id)

        if (obj.keys() == {self.current_user} and
                not obj[self.current_user]):
            pass
        elif not privileges.can_edit_members():
            return self.send_error_json(403, self.gettext("Unauthorized"))

        members = (
            self.db.query(database.ProjectMember)
            .filter(database.ProjectMember.project_id == project.id)
        ).all()
        members = {member.user_login: member for member in members}

        commands = []
        for login, user_info in obj.items():
            try:
                login = validate.fix_user_login(login)
            except validate.InvalidFormat as e:
                return self.send_error_json(400, self.gettext(e.message))
            if not user_info:
                if login in members:
                    logger.info("Removing member %r from project %d (%s)",
                                login, project.id, members[login].privileges)
                    self.db.delete(members.pop(login))
                    cmd = database.Command.member_remove(
                        self.current_user, project.id,
                        login,
                    )
                    self.db.add(cmd)
                    commands.append(cmd)
            else:
                try:
                    privileges = database.Privileges[user_info['privileges']]
                except KeyError:
                    return self.send_error_json(
                        400,
                        "Invalid privileges %r" % user_info.get('privileges'),
                    )
                if login in members:
                    logger.info("Changing member %r in project %d: %s -> %s",
                                login, project.id, members[login].privileges,
                                privileges)
                    members[login].privileges = privileges
                else:
                    logger.info("Adding member %r to project %d (%s)",
                                login, project.id, privileges)
                    member = database.ProjectMember(project=project,
                                                    user_login=login,
                                                    privileges=privileges)
                    members[login] = member
                    self.db.add(member)
                cmd = database.Command.member_add(
                    self.current_user, project.id,
                    login, privileges,
                )
                self.db.add(cmd)
                commands.append(cmd)

        for member in members.values():
            if member.privileges == database.Privileges.ADMIN:
                break
        else:
            self.db.rollback()
            return self.send_error_json(
                400,
                self.gettext("There must be one admin"),
            )

        self.db.commit()
        for cmd in commands:
            self.db.refresh(cmd)
            self.application.notify_project(project.id, cmd)

        self.set_status(204)
        return self.finish()


class ProjectImport(BaseHandler):
    def prepare(self):
        if not self.application.config['SQLITE3_IMPORT_ENABLED']:
            raise HTTPError(403)

    @api_auth
    @PROM_REQUESTS.async_('project_import')
    async def post(self):
        try:
            file = self.request.files['file'][0]
        except (KeyError, IndexError):
            raise MissingArgumentError('file') from None

        with tempfile.TemporaryDirectory(
            prefix='taguette_export_',
        ) as tmp_dir:
            filename = os.path.join(tmp_dir, 'db.sqlite3')

            with open(filename, 'wb') as fp:
                fp.write(file.body)

            project_id = self.get_body_argument('project_id', None)
            if project_id is None:
                return await self._list_projects(filename)
            else:
                try:
                    project_id = int(project_id)
                except ValueError:
                    self.set_status(400)
                    return await self.send_json({
                        'error': "Invalid project ID",
                    })
                return await self._import_project(filename, project_id)

    async def _list_projects(self, filename):
        try:
            src_db = database.connect(
                'sqlite:///%s' % filename,
                external=True,
            )()
        except database.UnknownVersion:
            return self.send_error_json(400, self.gettext(
                "This database is an unknown version. It might have been "
                + "written by a more recent version of JoaQDA, please check "
                + "for updates",
            ))
        except alembic.util.exc.CommandError:
            return self.send_error_json(500, self.gettext(
                "This database could not be updated to the current version",
            ))
        except (DatabaseError, NoSuchTableError):
            return self.send_error_json(400, self.gettext(
                "This is not a JoaQDA project file",
            ))

        projects = src_db.execute(database.Project.__table__.select())
        output = False
        for i, row in enumerate(projects):
            if not output:
                self.set_header(
                    'Content-Type', 'application/json; charset=utf-8',
                )
                self.write('{"projects": [')
                output = True
            else:
                self.write(',')
            self.write(json.dumps({
                'id': row['id'],
                'name': row['name'],
            }))
            if i == 100:
                await self.flush()
        if not output:
            self.write('{"projects": [')
        return await self.finish(']}')

    async def _import_project(self, filename, project_id):
        try:
            src_db = database.connect(
                'sqlite:///%s' % filename,
                external=True,
            )()
        except (DatabaseError, NoSuchTableError):
            return self.send_error_json(400, self.gettext(
                "This is not a JoaQDA project file",
            ))

        new_project_id = database.copy_project(
            src_db, self.db,
            project_id, self.current_user,
        )
        src_db.close()

        self.db.add(
            database.Command.project_import(self.current_user, new_project_id)
        )

        self.db.commit()

        return await self.send_json({'project_id': new_project_id})


class TooManyCommands(Exception):
    """There are too many commands, have the client reload instead.
    """


class ProjectEvents(BaseHandler):
    response_cancelled = False
    polling_clients = set()
    PROM_POLLING_CLIENTS.set_function(
        lambda: len(ProjectEvents.polling_clients)
    )

    wait_future = None

    @api_auth
    @PROM_REQUESTS.async_('events')
    async def get(self, project_id):
        ProjectEvents.polling_clients.add(self.request.remote_ip)
        tornado.log.access_log.info(
            "started %s %s (%s) (%s)",
            self.request.method,
            self.request.uri,
            self.request.remote_ip,
            self.current_user,
        )

        client_version = self.get_query_argument('version', None)
        if client_version != exact_version():
            return await self.send_json({'reload': True})

        from_id = int(self.get_query_argument('from'))
        project, _ = self.get_project(project_id)
        self.project_id = int(project_id)

        try:
            cmds_json = await self._get_commands(project.id, from_id)
        except TooManyCommands:
            return await self.send_json({'reload': True})
        except asyncio.CancelledError:
            return

        def _change_cmd_json(old):
            new = dict(old)
            new.pop('project_id')
            return new

        cmds_json = [_change_cmd_json(cmd) for cmd in cmds_json]

        return await self.send_json({'events': cmds_json})

    async def _get_commands(self, project_id, from_id):
        LIMIT = 20

        cmds = (
            self.db.query(database.Command)
            .filter(database.Command.id > from_id)
            .filter(database.Command.project_id == project_id)
            .limit(LIMIT)
        ).all()

        if len(cmds) >= LIMIT:
            raise TooManyCommands

        if cmds:
            return [cmd.to_json() for cmd in cmds]

        self.wait_future = Future()
        recheck = await self.application.observe_project(
            project_id,
            self.wait_future,
        )

        if recheck:
            cmds = (
                self.db.query(database.Command)
                .filter(database.Command.id > from_id)
                .filter(database.Command.project_id == project_id)
                .limit(LIMIT)
            ).all()
            if cmds:
                self.wait_future.cancel()
                self.application.unobserve_project(
                    self.project_id,
                    self.wait_future,
                )
                self.wait_future = None
                return [cmd.to_json() for cmd in cmds]

        self.db.expire_all()

        self.close_db_connection()

        return [await self.wait_future]

    def on_connection_close(self):
        self.response_cancelled = True
        if self.wait_future:
            self.wait_future.cancel()
        self.application.unobserve_project(self.project_id, self.wait_future)

    def on_finish(self):
        super(ProjectEvents, self).on_finish()
        ProjectEvents.polling_clients.discard(self.request.remote_ip)

    def _log(self):
        if not self.response_cancelled:
            self.application.log_request(self)
        else:
            tornado.log.access_log.info(
                "aborted %s %s (%s) %.2fms",
                self.request.method,
                self.request.uri,
                self.request.remote_ip,
                1000.0 * self.request.request_time(),
            )
