import logging
import opentelemetry.trace

import json
from sqlalchemy import or_

from .models import Project, Privileges, ProjectMember, TextDirection, \
    Document, Command, Highlight, Memo, Tag, ProjectExtras, MediaFile, \
    highlight_tags
from ..exchange import convert
from .. import project_extras
from ..utils import DefaultMap
from .. import validate


logger = logging.getLogger(__name__)
tracer = opentelemetry.trace.get_tracer(__name__)


@tracer.start_as_current_span('taguette/copy_project')
def copy_project(
    src_db, dest_db,
    project_id, user_login,
    document_ids=None,
):
    """Copy a project between databases.

    If ``document_ids`` is given, only those documents (and their highlights,
    memos and media) are copied; the codes are always copied entirely.
    """
    def copy(
        table, pkey, fkeys, size,
        *, condition=None, transform=None, validators=None
    ):
        return copy_table(
            src_db, dest_db,
            table, pkey, fkeys,
            batch_size=size,
            condition=condition, transform=transform, validators=validators,
        )

    def insert(table, values):
        ins = dest_db.execute(
            table.insert(),
            values,
        )
        return ins

    project = src_db.execute(
        Project.__table__.select().where(Project.id == project_id)
    ).fetchone()
    if project is None:
        raise KeyError("project ID not found")
    validate.project_name(project['name'])
    validate.description(project['description'])
    project = dict(project)
    project.pop('id')
    new_project_id, = insert(Project.__table__, project).inserted_primary_key
    mapping_project = {project_id: new_project_id}

    insert(
        ProjectMember.__table__,
        dict(
            project_id=new_project_id,
            user_login=user_login,
            privileges=Privileges.ADMIN,
        ),
    )

    mapping_document = copy(
        Document.__table__, 'id',
        dict(project_id=mapping_project),
        2,
        condition=(
            (Document.project_id == project_id)
            & (Document.id.in_(list(document_ids)))
            if document_ids is not None
            else Document.project_id == project_id
        ),
        validators=dict(
            name=validate.document_name,
            description=validate.description,
            filename=validate.filename,
            contents=convert.is_html_safe,
        ),
    )

    mapping_tags = copy(
        Tag.__table__, 'id',
        dict(project_id=mapping_project),
        50,
        condition=Tag.project_id == project_id,
        validators=dict(
            path=validate.tag_path,
            description=validate.description,
        ),
    )

    if document_ids is not None:
        memo_condition = (
            (Memo.project_id == project_id)
            & or_(
                Memo.document_id.is_(None),
                Memo.document_id.in_(list(mapping_document.keys())),
            )
        )
    else:
        memo_condition = Memo.project_id == project_id
    mapping_memos = copy(
        Memo.__table__, 'id',
        dict(
            project_id=mapping_project,
            document_id=DefaultMap(lambda key: None, mapping_document),
            tag_id=DefaultMap(lambda key: None, mapping_tags),
            user_login=DefaultMap(lambda key: user_login, {}),
        ),
        50,
        condition=memo_condition,
        validators=dict(
            title=lambda v: isinstance(v, str) and 0 < len(v) <= 200,
            content=validate.description,
        ),
    )

    mapping_highlights = copy(
        Highlight.__table__, 'id',
        dict(document_id=mapping_document),
        50,
        condition=Highlight.document_id.in_(mapping_document.keys()),
        validators=dict(
            start_offset=lambda v: isinstance(v, int) and v >= 0,
            end_offset=lambda v: isinstance(v, int) and v > 0,
            snippet=convert.is_html_safe,
        ),
    )

    copy(
        highlight_tags, None,
        dict(highlight_id=mapping_highlights, tag_id=mapping_tags),
        200,
        condition=highlight_tags.c.tag_id.in_(mapping_tags.keys()),
    )

    copy(
        MediaFile.__table__, 'id',
        dict(
            project_id=mapping_project,
            document_id=DefaultMap(lambda key: None, mapping_document),
        ),
        2,
        condition=(
            (MediaFile.project_id == project_id)
            & MediaFile.document_id.in_(list(mapping_document.keys()))
        ),
        validators=dict(filename=validate.filename),
    )

    extras_row = src_db.execute(
        ProjectExtras.__table__.select()
        .where(ProjectExtras.project_id == project_id)
    ).fetchone()
    if extras_row is not None:
        try:
            extras = project_extras.remap(
                json.loads(extras_row['data']),
                mapping_document, mapping_tags, mapping_memos,
            )
        except (ValueError, TypeError, KeyError, AttributeError):
            logger.warning("Dropping invalid extras while copying project")
        else:
            insert(
                ProjectExtras.__table__,
                dict(
                    project_id=new_project_id,
                    version=1,
                    data=json.dumps(extras),
                ),
            )

    def validate_text_direction(direction):
        try:
            TextDirection[direction]
        except KeyError:
            raise ValueError("Invalid text direction") from None
        return True

    def transform_command(cmd):
        payload = cmd['payload']

        if payload['type'] not in Command.TYPES:
            raise ValueError("Unknown command %r" % payload['type'])

        method = getattr(Command, payload['type'])
        expected_columns = (
            set(method.columns)
            | {'date', 'user_login', 'payload'}
        )
        expected_payload_fields = set(method.payload_fields) | {'type'}

        if {k for k, v in cmd.items() if v is not None} != expected_columns:
            raise ValueError("Command doesn't have expected columns")

        if payload.keys() != expected_payload_fields:
            raise ValueError("Command doesn't have expected fields")

        def mv(mapping, value):
            return mapping.get(value, -abs(value))

        field_validators = dict(
            type=lambda v: True,
            description=validate.description,
            project_name=validate.project_name,
            document_name=validate.document_name,
            text_direction=validate_text_direction,
            highlight_id=lambda v: isinstance(v, int),
            start_offset=lambda v: isinstance(v, int) and v >= 0,
            end_offset=lambda v: isinstance(v, int) and v > 0,
            tags=lambda v: (
                isinstance(v, list)
                and all(isinstance(e, int) for e in v)
            ),
            tag_id=lambda v: isinstance(v, int),
            tag_path=validate.tag_path,
            src_tag_id=lambda v: isinstance(v, int),
            dest_tag_id=lambda v: isinstance(v, int),
            member=validate.user_login,
            privileges=lambda v: v in Privileges.__members__,
        )

        field_transformers = dict(
            highlight_id=lambda v: mv(mapping_highlights, v),
            tag_id=lambda v: mv(mapping_tags, v),
            src_tag_id=lambda v: mv(mapping_tags, v),
            tags=lambda tags: [mv(mapping_tags, t) for t in tags],
        )

        for field, value in list(payload.items()):
            try:
                if not field_validators[field](value):
                    raise ValueError("Invalid field %r in command" % field)
            except validate.InvalidFormat:
                raise ValueError("Invalid field %r in command" % field) from None
            if field in field_transformers:
                payload[field] = field_transformers[field](value)

        return dict(cmd.items(), payload=payload)

    copy(
        Command.__table__, 'id',
        dict(
            user_login=DefaultMap(lambda key: user_login, {}),
            project_id=mapping_project,
            document_id=DefaultMap(
                lambda key: None if key is None else -abs(key),
                mapping_document,
            ),
        ),
        100,
        condition=Command.project_id == project_id,
        transform=transform_command,
    )

    dest_db.commit()

    return new_project_id


def copy_table(
    src_db, dest_db, table,
    pkey, fkeys,
    *, batch_size=50, condition=None, transform=None, validators=None
):
    """Copy all data in a table across database connections.

    :param src_db: The SQLAlchemy ``Connection`` or ``Session`` to copy from.
    :param dest_db: The SQLAlchemy ``Connection`` or ``Session`` to copy into.
    :param table: The SQLAlchemy ``Table`` we are copying. It should exist on
        both the source and destination databases.
    :param pkey: The field in the table that is the primary key and should be
        reset during the copy (so new values get generated when inserting in
        the destination and no conflict occurs).
    :param fkeys: A dictionary associating the name of the fields that are
        foreign keys to a dictionary mapping the keys.
    :param transform: Function to apply on each row.
    """
    query = table.select()
    if pkey is not None:
        query = query.order_by(pkey)
    if condition is not None:
        query = query.where(condition)
    query = src_db.execute(query)
    assert pkey is None or pkey in query.keys()
    assert all(field in query.keys() for field in fkeys)
    mapping = {}
    batch = query.fetchmany(batch_size)
    orig_pkey = None
    while batch:
        for row in batch:
            row = dict(row)
            if pkey is not None:
                orig_pkey = row[pkey]
                row = dict(row)
                row.pop(pkey)
            for field, fkey_map in fkeys.items():
                row[field] = fkey_map[row[field]]
            if transform is not None:
                row = transform(row)
            if validators:
                for key, value in row.items():
                    if key in validators:
                        try:
                            if not validators[key](value):
                                raise ValueError(
                                    "Data failed validation (column %r)" % key,
                                )
                        except validate.InvalidFormat:
                            raise ValueError(
                                "Data failed validation (column %r)" % key,
                            ) from None

            ins = dest_db.execute(
                table.insert(),
                row,
            )
            if pkey is not None:
                mapping[orig_pkey], = ins.inserted_primary_key
        batch = query.fetchmany(batch_size)
    return mapping
