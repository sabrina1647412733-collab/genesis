"""Enforce provenance and immutable used inputs across API and direct SQL writes."""
from alembic import op
revision='b20_science_guards'
down_revision='a1ada42f9fa9'
branch_labels=None
depends_on=None

def upgrade():
    op.execute('''CREATE FUNCTION genesis_guard_sequence() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.evidence_type = 'REAL_DATA' AND EXISTS (
        SELECT 1 FROM species WHERE id=NEW.species_id AND is_non_avian_dinosaur
      ) THEN RAISE EXCEPTION 'non-avian dinosaur cannot have verified real DNA' USING ERRCODE='23514'; END IF;
      IF TG_OP='UPDATE' AND EXISTS (SELECT 1 FROM job_sequences WHERE sequence_id=OLD.id)
        AND ROW(NEW.species_id,NEW.file_id,NEW.source_id,NEW.gene_name,NEW.accession,NEW.accession_version,NEW.bases,NEW.sha256,NEW.evidence_type,NEW.retrieved_at,NEW.provenance,NEW.label)
        IS DISTINCT FROM ROW(OLD.species_id,OLD.file_id,OLD.source_id,OLD.gene_name,OLD.accession,OLD.accession_version,OLD.bases,OLD.sha256,OLD.evidence_type,OLD.retrieved_at,OLD.provenance,OLD.label)
      THEN RAISE EXCEPTION 'used scientific inputs are immutable' USING ERRCODE='23514'; END IF;
      RETURN NEW;
    END $$''')
    op.execute('CREATE TRIGGER guard_sequence BEFORE INSERT OR UPDATE ON gene_sequences FOR EACH ROW EXECUTE FUNCTION genesis_guard_sequence()')
    op.execute('''CREATE FUNCTION genesis_guard_species() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.is_non_avian_dinosaur AND EXISTS (SELECT 1 FROM gene_sequences WHERE species_id=NEW.id AND evidence_type='REAL_DATA')
      THEN RAISE EXCEPTION 'species with real DNA cannot be a non-avian dinosaur' USING ERRCODE='23514'; END IF;
      RETURN NEW;
    END $$''')
    op.execute('CREATE TRIGGER guard_species BEFORE UPDATE ON species FOR EACH ROW EXECUTE FUNCTION genesis_guard_species()')

def downgrade():
    op.execute('DROP TRIGGER guard_species ON species')
    op.execute('DROP FUNCTION genesis_guard_species()')
    op.execute('DROP TRIGGER guard_sequence ON gene_sequences')
    op.execute('DROP FUNCTION genesis_guard_sequence()')
