"""add project extras and media files

Revision ID: a7d4c1e90b3f
Revises: 3f9a1c7e5b20
Create Date: 2026-11-27 20:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'a7d4c1e90b3f'
down_revision = '3f9a1c7e5b20'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'project_extras',
        sa.Column('project_id', sa.Integer(), nullable=False),
        sa.Column('version', sa.Integer(), nullable=False),
        sa.Column('data', sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(
            ['project_id'], ['projects.id'],
            name=op.f('fk_project_extras_project_id_projects'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('project_id', name=op.f('pk_project_extras')),
    )
    op.create_table(
        'media_files',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('project_id', sa.Integer(), nullable=False),
        sa.Column('document_id', sa.Integer(), nullable=True),
        sa.Column('filename', sa.String(length=200), nullable=False),
        sa.Column('mimetype', sa.String(length=100), nullable=False),
        sa.Column('created', sa.DateTime(), nullable=False),
        sa.Column('data', sa.LargeBinary(), nullable=False),
        sa.ForeignKeyConstraint(
            ['project_id'], ['projects.id'],
            name=op.f('fk_media_files_project_id_projects'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['document_id'], ['documents.id'],
            name=op.f('fk_media_files_document_id_documents'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_media_files')),
        sqlite_autoincrement=True,
    )
    with op.batch_alter_table('media_files', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_media_files_project_id'),
                              ['project_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_media_files_document_id'),
                              ['document_id'], unique=False)


def downgrade():
    with op.batch_alter_table('media_files', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_media_files_document_id'))
        batch_op.drop_index(batch_op.f('ix_media_files_project_id'))
    op.drop_table('media_files')
    op.drop_table('project_extras')
