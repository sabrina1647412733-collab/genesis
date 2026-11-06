"""Add research subjects and grouped simulations without rewriting existing records."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql as pg

revision = 'd40_unified_research'
down_revision = 'c30_catalog_fields'
branch_labels = depends_on = None

def upgrade():
    op.add_column('research_projects', sa.Column('species_id', pg.UUID(as_uuid=True), nullable=True))
    op.add_column('research_projects', sa.Column('subject_snapshot', pg.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")))
    op.create_foreign_key('fk_project_species', 'research_projects', 'species', ['species_id'], ['id'], ondelete='RESTRICT')
    op.create_index('ix_research_projects_species_id', 'research_projects', ['species_id'])
    op.create_table('simulation_comparisons',
        sa.Column('id', pg.UUID(as_uuid=True), primary_key=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('project_id', pg.UUID(as_uuid=True), sa.ForeignKey('research_projects.id', ondelete='RESTRICT')),
        sa.Column('reference_sequence_id', pg.UUID(as_uuid=True), sa.ForeignKey('gene_sequences.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('parameters', pg.JSONB(), nullable=False),
        sa.Column('status', sa.String(20), nullable=False),
        sa.Column('started_at', sa.DateTime(timezone=True)), sa.Column('finished_at', sa.DateTime(timezone=True)),
        sa.Column('summary', pg.JSONB()), sa.Column('error', sa.Text()),
        sa.CheckConstraint("status IN ('pending','running','completed','failed','interrupted')", name='ck_comparison_status'))
    op.create_index('ix_simulation_comparisons_project_id', 'simulation_comparisons', ['project_id'])
    op.add_column('analysis_jobs', sa.Column('comparison_id', pg.UUID(as_uuid=True)))
    op.add_column('analysis_jobs', sa.Column('comparison_condition', sa.Integer()))
    op.add_column('analysis_jobs', sa.Column('comparison_repeat', sa.Integer()))
    op.create_foreign_key('fk_job_comparison', 'analysis_jobs', 'simulation_comparisons', ['comparison_id'], ['id'], ondelete='RESTRICT')
    op.create_index('ix_analysis_jobs_comparison_id', 'analysis_jobs', ['comparison_id'])

def downgrade():
    # Deliberately do not offer a data-dropping downgrade for research records.
    raise RuntimeError('Research migration is additive; restore a verified backup rather than dropping research records.')
