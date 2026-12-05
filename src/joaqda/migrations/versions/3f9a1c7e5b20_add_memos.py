"""add memos

Revision ID: 3f9a1c7e5b20
Revises: db5e31a0233d
Create Date: 2026-11-27 16:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = '3f9a1c7e5b20'
down_revision = 'db5e31a0233d'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'memos',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('project_id', sa.Integer(), nullable=False),
        sa.Column('document_id', sa.Integer(), nullable=True),
        sa.Column('tag_id', sa.Integer(), nullable=True),
        sa.Column('user_login', sa.String(length=30), nullable=False),
        sa.Column('title', sa.String(length=200), nullable=False),
        sa.Column('content', sa.Text(), nullable=False),
        sa.Column('created', sa.DateTime(), nullable=False),
        sa.Column('updated', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ['project_id'], ['projects.id'],
            name=op.f('fk_memos_project_id_projects'), ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['document_id'], ['documents.id'],
            name=op.f('fk_memos_document_id_documents'), ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(
            ['tag_id'], ['tags.id'],
            name=op.f('fk_memos_tag_id_tags'), ondelete='SET NULL',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_memos')),
        sqlite_autoincrement=True,
    )
    with op.batch_alter_table('memos', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_memos_project_id'),
                              ['project_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_memos_document_id'),
                              ['document_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_memos_tag_id'),
                              ['tag_id'], unique=False)


def downgrade():
    with op.batch_alter_table('memos', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_memos_tag_id'))
        batch_op.drop_index(batch_op.f('ix_memos_document_id'))
        batch_op.drop_index(batch_op.f('ix_memos_project_id'))
    op.drop_table('memos')
