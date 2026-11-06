"""Enforce complete comparison summaries and unique nonnegative run coordinates."""
from alembic import op
revision = 'd41_comparison_guards'
down_revision = 'd40_unified_research'
branch_labels = depends_on = None

def upgrade():
    op.create_check_constraint('ck_comparison_completed', 'simulation_comparisons', "status != 'completed' OR (summary IS NOT NULL AND finished_at IS NOT NULL)")
    op.create_check_constraint('ck_job_comparison_coordinates', 'analysis_jobs', '(comparison_id IS NULL AND comparison_condition IS NULL AND comparison_repeat IS NULL) OR (comparison_id IS NOT NULL AND comparison_condition IS NOT NULL AND comparison_repeat IS NOT NULL AND comparison_condition >= 0 AND comparison_repeat >= 0)')
    op.create_unique_constraint('uq_job_comparison_run', 'analysis_jobs', ['comparison_id', 'comparison_condition', 'comparison_repeat'])

def downgrade():
    op.drop_constraint('uq_job_comparison_run', 'analysis_jobs', type_='unique')
    op.drop_constraint('ck_job_comparison_coordinates', 'analysis_jobs', type_='check')
    op.drop_constraint('ck_comparison_completed', 'simulation_comparisons', type_='check')
