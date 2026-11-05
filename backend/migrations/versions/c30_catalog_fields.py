"""Add catalogue fields for the 100-entry dinosaur archive (rank, clade, status, notes)."""
from alembic import op
import sqlalchemy as sa

revision = 'c30_catalog_fields'
down_revision = 'b20_science_guards'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('species', sa.Column('taxon_rank', sa.String(20), nullable=False, server_default='species'))
    op.add_column('species', sa.Column('clade', sa.String(40), nullable=True))
    op.add_column('species', sa.Column('description', sa.Text(), nullable=False, server_default=''))
    op.add_column('species', sa.Column('image_status', sa.String(20), nullable=False, server_default='missing'))
    op.add_column('species', sa.Column('uncertainty', sa.Text(), nullable=False, server_default=''))
    op.create_index('ix_species_clade', 'species', ['clade'])
    op.create_index('ix_species_region', 'species', ['region'])
    op.create_check_constraint('ck_species_rank', 'species', "taxon_rank IN ('genus','species')")
    op.create_check_constraint('ck_species_image_status', 'species', "image_status IN ('missing','available')")
    op.create_check_constraint(
        'ck_species_clade', 'species',
        "clade IS NULL OR clade IN ('兽脚类','蜥脚形类','鸟脚类','角龙类','剑龙类','甲龙类','肿头龙类')")


def downgrade():
    op.drop_constraint('ck_species_clade', 'species', type_='check')
    op.drop_constraint('ck_species_image_status', 'species', type_='check')
    op.drop_constraint('ck_species_rank', 'species', type_='check')
    op.drop_index('ix_species_region', table_name='species')
    op.drop_index('ix_species_clade', table_name='species')
    for column in ('uncertainty', 'image_status', 'description', 'clade', 'taxon_rank'):
        op.drop_column('species', column)
