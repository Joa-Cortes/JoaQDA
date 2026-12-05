"""add team sync tables

Revision ID: b8e2d5f10c47
Revises: a7d4c1e90b3f
Create Date: 2026-12-02 08:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'b8e2d5f10c47'
down_revision = 'a7d4c1e90b3f'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'sync_project',
        sa.Column('project_id', sa.Integer(), nullable=False),
        sa.Column('uid', sa.String(length=36), nullable=False),
        sa.Column('member', sa.String(length=60), nullable=False),
        sa.ForeignKeyConstraint(
            ['project_id'], ['projects.id'],
            name=op.f('fk_sync_project_project_id_projects'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('project_id', name=op.f('pk_sync_project')),
    )
    op.create_index(op.f('ix_sync_project_uid'), 'sync_project', ['uid'])
    op.create_table(
        'sync_meta',
        sa.Column('uid', sa.String(length=36), nullable=False),
        sa.Column('project_id', sa.Integer(), nullable=False),
        sa.Column('kind', sa.String(length=12), nullable=False),
        sa.Column('local_id', sa.Integer(), nullable=True),
        sa.Column('author', sa.String(length=60), nullable=False),
        sa.Column('updated', sa.String(length=40), nullable=False),
        sa.Column('digest', sa.String(length=40), nullable=False),
        sa.Column('base', sa.String(length=40), nullable=False,
                  server_default=''),
        sa.Column('deleted', sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(
            ['project_id'], ['projects.id'],
            name=op.f('fk_sync_meta_project_id_projects'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('uid', name=op.f('pk_sync_meta')),
    )
    op.create_index(op.f('ix_sync_meta_project_id'), 'sync_meta',
                    ['project_id'])
    op.create_index('idx_sync_meta_local', 'sync_meta',
                    ['project_id', 'kind', 'local_id'])
    op.create_table(
        'sync_alias',
        sa.Column('uid', sa.String(length=36), nullable=False),
        sa.Column('canonical', sa.String(length=36), nullable=False),
        sa.PrimaryKeyConstraint('uid', name=op.f('pk_sync_alias')),
    )


def downgrade():
    op.drop_table('sync_alias')
    op.drop_index('idx_sync_meta_local', table_name='sync_meta')
    op.drop_index(op.f('ix_sync_meta_project_id'), table_name='sync_meta')
    op.drop_table('sync_meta')
    op.drop_index(op.f('ix_sync_project_uid'), table_name='sync_project')
    op.drop_table('sync_project')
