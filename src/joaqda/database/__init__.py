import alembic.command
import alembic.config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
import logging
import opentelemetry.trace
import os
import shutil
import sqlite3
import time
from sqlalchemy import engine_from_config
import sqlalchemy.engine
import sqlalchemy.event
from sqlalchemy.exc import NoSuchTableError
from sqlalchemy.orm import sessionmaker
import sys

import joaqda
from .base import PROM_DATABASE_VERSION
from .copy import copy_project
from .models import Base, JSON, User, Project, Privileges, ProjectMember, \
    TextDirection, Document, Command, Highlight, Memo, Tag, \
    ProjectExtras, MediaFile, highlight_tags


logger = logging.getLogger(__name__)
tracer = opentelemetry.trace.get_tracer(__name__)


class UnknownVersion(ValueError):
    """Unknown database version"""


def set_sqlite_pragma(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


BACKUP_KEEP = 10


def backup_sqlite(db_url, keep=BACKUP_KEEP):
    """Make a dated copy of a SQLite database, at most once per day.

    Backups go in a ``backups`` directory next to the database file; only the
    ``keep`` most recent ones are retained. Failures are logged, never raised:
    a failed backup must not prevent the application from starting.
    Set JOAQDA_NO_BACKUP=1 to disable.
    """
    if os.environ.get('JOAQDA_NO_BACKUP'):
        return None
    if not db_url.startswith('sqlite:///') or db_url == 'sqlite:///:memory:':
        return None
    path = db_url[len('sqlite:///'):]
    try:
        if not os.path.isfile(path) or os.path.getsize(path) == 0:
            return None
        directory = os.path.join(os.path.dirname(os.path.abspath(path)),
                                 'backups')
        os.makedirs(directory, exist_ok=True)
        stem = os.path.splitext(os.path.basename(path))[0]
        target = os.path.join(
            directory,
            '%s-%s.sqlite3' % (stem, time.strftime('%Y%m%d')),
        )
        if os.path.exists(target):
            return None
        src = sqlite3.connect(path)
        try:
            dst = sqlite3.connect(target + '.tmp')
            try:
                src.backup(dst)
            finally:
                dst.close()
        finally:
            src.close()
        os.replace(target + '.tmp', target)
        logger.info("Database backup created: %s", target)
        old = sorted(
            f for f in os.listdir(directory)
            if f.startswith(stem + '-') and f.endswith('.sqlite3')
        )
        for f in old[:-keep]:
            os.remove(os.path.join(directory, f))
        return target
    except Exception:
        logger.exception("Couldn't create database backup")
        return None


def connect(db_url, *, external=False, create_tables=None):
    """Connect to the database using an environment variable.
    """
    if create_tables is None:
        create_tables = not external

    if isinstance(db_url, dict):
        db_dict = db_url
        db_url = db_dict['url']
    else:
        db_dict = {'url': db_url}

    if db_url.startswith('sqlite:') and not external:
        # A restore chosen in the previous session is applied now, before
        # anything opens the file.
        from ..team import backup as team_backup
        db_file = sqlalchemy.engine.url.make_url(db_url).database
        if db_file and db_file != ':memory:':
            try:
                safety = team_backup.apply_pending(db_file)
                if safety:
                    logger.warning("Restored from backup; previous database "
                                   "kept as %s", safety)
            except Exception:
                logger.exception("Couldn't apply the pending restore")

    logger.info("Connecting to SQL database %r", db_url)
    if db_url.startswith('sqlite:'):
        db_dict['connect_args'] = {'check_same_thread': False}
    engine = engine_from_config(db_dict, prefix='')

    if db_url.startswith('sqlite:'):
        sqlalchemy.event.listen(
            engine,
            "connect",
            set_sqlite_pragma,
        )

        if external:
            logger.info("Database is not trusted")

            @sqlalchemy.event.listens_for(engine, "connect")
            def secure(dbapi_connection, connection_record):
                cursor = dbapi_connection.cursor()
                cursor.execute("PRAGMA trusted_schema=OFF")
                cursor.execute('PRAGMA cell_size_check=ON')
                cursor.execute('PRAGMA mmap_size=0')
                cursor.close()

            conn = engine.connect()
            conn.exec_driver_sql('PRAGMA quick_check')
            conn.close()

    alembic_cfg = alembic.config.Config()
    alembic_cfg.set_main_option('script_location', 'joaqda:migrations')
    alembic_cfg.set_main_option('sqlalchemy.url', db_url)

    with engine.connect() as conn:
        if engine.dialect.has_table(conn, Project.__tablename__):
            if not external:
                backup_sqlite(db_url)

            if not engine.dialect.has_table(conn, 'alembic_version'):
                raise NoSuchTableError('alembic_version')

            _auto_upgrade_db(db_url, conn, alembic_cfg, external)

            for table in Base.metadata.sorted_tables:
                if not engine.dialect.has_table(conn, table.name):
                    raise NoSuchTableError(table.name)
        elif create_tables:
            if db_url.startswith('sqlite:'):
                conn.exec_driver_sql(
                    "PRAGMA auto_vacuum=1;"
                )

            logger.warning("The tables don't seem to exist; creating")
            Base.metadata.create_all(bind=engine)

            alembic.command.stamp(alembic_cfg, "head")

            if db_url.startswith('sqlite:'):
                conn.exec_driver_sql(
                    "PRAGMA application_id=0x54677474;"
                )
        else:
            raise NoSuchTableError('projects')

    conn = engine.connect()
    revision = MigrationContext.configure(conn).get_current_revision()
    PROM_DATABASE_VERSION.labels(revision).set(1)

    DBSession = sessionmaker(bind=engine)

    return DBSession


def _auto_upgrade_db(db_url, conn, alembic_cfg, external):
    context = MigrationContext.configure(conn)
    current_rev = context.get_current_revision()
    scripts = ScriptDirectory.from_config(alembic_cfg)
    if [current_rev] != scripts.get_heads():
        logger.warning("Database schema is out of date: %s", current_rev)
        _ = joaqda.trans.gettext
        if db_url.startswith('sqlite:'):
            if not external:
                print(_(
                    "\n    The database schema used by JoaQDA has "
                    "changed! We will try to\n    update your workspace "
                    "automatically.\n"), file=sys.stderr, flush=True)
                assert db_url.startswith('sqlite:///')
                assert os.path.exists(db_url[10:])
                backup = db_url[10:] + '.bak'
                shutil.copy2(db_url[10:], backup)
                logger.warning(
                    "Performing automated update, backup file: %s", backup,
                )
                print(
                    _("\n    A backup copy of your database file has been "
                      "created. If the update\n    goes horribly wrong, "
                      "make sure to keep that file, and let us know:\n    "
                      "%(backup)s\n") % dict(backup=backup),
                    file=sys.stderr, flush=True,
                )
            try:
                scripts.get_revision(current_rev)
            except alembic.util.exc.CommandError as e:
                raise UnknownVersion from e
            alembic.command.upgrade(alembic_cfg, 'head')
        else:
            print(_("\n    The database schema used by JoaQDA has "
                    "changed! Because you are not using\n    SQLite, we "
                    "will not attempt a migration automatically; back up "
                    "your data and\n    use `joaqda --database=%(url)s "
                    "migrate` if you want to proceed.") % dict(url=db_url),
                  file=sys.stderr, flush=True)
            sys.exit(3)
    else:
        logger.info("Database is up to date: %s", current_rev)


def migrate(db_url, revision):
    alembic_cfg = alembic.config.Config()
    alembic_cfg.set_main_option('script_location', 'joaqda:migrations')
    alembic_cfg.set_main_option('sqlalchemy.url', db_url)

    logger.warning("Performing database upgrade")
    alembic.command.upgrade(alembic_cfg, revision)
