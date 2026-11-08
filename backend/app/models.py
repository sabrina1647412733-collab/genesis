from datetime import datetime
from uuid import UUID, uuid4
from sqlalchemy import String, Text, Integer, BigInteger, Boolean, DateTime, ForeignKey, CheckConstraint, UniqueConstraint, Index, func
from sqlalchemy.dialects.postgresql import UUID as PGUUID, JSONB
from sqlalchemy.orm import Mapped, mapped_column
from .db import Base

class Identified:
    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

class DataSource(Identified, Base):
    __tablename__ = 'data_sources'
    name: Mapped[str] = mapped_column(String(200), unique=True)
    url: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(String(40))
    license_note: Mapped[str | None] = mapped_column(Text)
    last_successful_sync: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    sync_error: Mapped[str | None] = mapped_column(Text)

class Species(Identified, Base):
    __tablename__ = 'species'
    scientific_name: Mapped[str] = mapped_column(String(200), unique=True)
    common_name: Mapped[str] = mapped_column(String(120), default='')
    taxonomy: Mapped[str] = mapped_column(Text, default='')
    evolutionary_period: Mapped[str | None] = mapped_column(String(100), index=True)
    region: Mapped[str | None] = mapped_column(String(200), index=True)
    is_non_avian_dinosaur: Mapped[bool] = mapped_column(Boolean, default=False)
    dna_evidence: Mapped[str] = mapped_column(Text)
    research_notes: Mapped[str] = mapped_column(Text, default='')
    source_id: Mapped[UUID] = mapped_column(ForeignKey('data_sources.id', ondelete='RESTRICT'), index=True)
    # Catalogue fields: a dinosaur entry is either a genus introduction or a species dossier,
    # and manual curators need to see at a glance which parts are still unverified.
    taxon_rank: Mapped[str] = mapped_column(String(20), default='species', server_default='species')
    clade: Mapped[str | None] = mapped_column(String(40), index=True)
    description: Mapped[str] = mapped_column(Text, default='')
    image_status: Mapped[str] = mapped_column(String(20), default='missing', server_default='missing')
    uncertainty: Mapped[str] = mapped_column(Text, default='')
    __table_args__ = (CheckConstraint("NOT is_non_avian_dinosaur OR dna_evidence = 'NO_VERIFIED_DNA'", name='ck_species_dinosaur_evidence'),
        CheckConstraint("taxon_rank IN ('genus','species')", name='ck_species_rank'),
        CheckConstraint("image_status IN ('missing','available')", name='ck_species_image_status'),
        CheckConstraint("clade IS NULL OR clade IN ('兽脚类','蜥脚形类','鸟脚类','角龙类','剑龙类','甲龙类','肿头龙类')", name='ck_species_clade'))

class Specimen(Identified, Base):
    __tablename__ = 'specimens'
    species_id: Mapped[UUID] = mapped_column(ForeignKey('species.id', ondelete='RESTRICT'), index=True)
    catalog_number: Mapped[str] = mapped_column(String(160))
    institution: Mapped[str] = mapped_column(String(200))
    discovery_location: Mapped[str] = mapped_column(Text)
    geological_age: Mapped[str] = mapped_column(String(160))
    literature: Mapped[list] = mapped_column(JSONB, default=list)
    source_id: Mapped[UUID] = mapped_column(ForeignKey('data_sources.id', ondelete='RESTRICT'), index=True)
    __table_args__ = (UniqueConstraint('institution', 'catalog_number', name='uq_specimen_catalog'),)

class ResearchProject(Identified, Base):
    __tablename__ = 'research_projects'
    title: Mapped[str] = mapped_column(String(200), index=True)
    description: Mapped[str] = mapped_column(Text, default='')
    species_id: Mapped[UUID | None] = mapped_column(ForeignKey('species.id', ondelete='RESTRICT'), index=True)
    subject_snapshot: Mapped[dict] = mapped_column(JSONB, default=dict, server_default='{}')

class SimulationComparison(Identified, Base):
    __tablename__ = 'simulation_comparisons'
    project_id: Mapped[UUID | None] = mapped_column(ForeignKey('research_projects.id', ondelete='RESTRICT'), index=True)
    reference_sequence_id: Mapped[UUID] = mapped_column(ForeignKey('gene_sequences.id', ondelete='RESTRICT'))
    parameters: Mapped[dict] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(String(20), default='pending')
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    summary: Mapped[dict | None] = mapped_column(JSONB)
    error: Mapped[str | None] = mapped_column(Text)
    __table_args__ = (CheckConstraint("status IN ('pending','running','completed','failed','interrupted')", name='ck_comparison_status'),
        CheckConstraint("status != 'completed' OR (summary IS NOT NULL AND finished_at IS NOT NULL)", name='ck_comparison_completed'))

class SequenceFile(Identified, Base):
    __tablename__ = 'sequence_files'
    original_name: Mapped[str] = mapped_column(String(180))
    relative_path: Mapped[str] = mapped_column(Text, unique=True)
    byte_size: Mapped[int] = mapped_column(BigInteger)
    sha256: Mapped[str] = mapped_column(String(64), index=True)
    media_type: Mapped[str] = mapped_column(String(100), default='text/x-fasta')
    __table_args__ = (CheckConstraint('byte_size > 0 AND byte_size <= 200000', name='ck_sequence_file_size'), CheckConstraint("sha256 ~ '^[0-9a-f]{64}$'", name='ck_sequence_file_hash'))

class GeneSequence(Identified, Base):
    __tablename__ = 'gene_sequences'
    species_id: Mapped[UUID | None] = mapped_column(ForeignKey('species.id', ondelete='RESTRICT'), index=True)
    file_id: Mapped[UUID] = mapped_column(ForeignKey('sequence_files.id', ondelete='RESTRICT'), index=True)
    source_id: Mapped[UUID | None] = mapped_column(ForeignKey('data_sources.id', ondelete='RESTRICT'), index=True)
    label: Mapped[str] = mapped_column(String(120))
    gene_name: Mapped[str | None] = mapped_column(String(60), index=True)
    accession: Mapped[str | None] = mapped_column(String(80), index=True)
    accession_version: Mapped[int | None] = mapped_column(Integer)
    sequence_length: Mapped[int] = mapped_column(Integer)
    bases: Mapped[str] = mapped_column(Text)
    sha256: Mapped[str] = mapped_column(String(64), index=True)
    evidence_type: Mapped[str] = mapped_column(String(30), default='USER_PROVIDED', index=True)
    retrieved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    provenance: Mapped[dict] = mapped_column(JSONB, default=dict)
    __table_args__ = (
        CheckConstraint("evidence_type IN ('REAL_DATA','USER_PROVIDED','SIMULATION')", name='ck_sequence_evidence'),
        CheckConstraint("evidence_type != 'REAL_DATA' OR (source_id IS NOT NULL AND accession IS NOT NULL AND accession_version IS NOT NULL AND accession_version > 0 AND retrieved_at IS NOT NULL AND species_id IS NOT NULL AND gene_name IS NOT NULL)", name='ck_real_sequence_provenance'),
        CheckConstraint("sequence_length = length(bases) AND sequence_length BETWEEN 1 AND 20000 AND bases ~ '^[ACGTN]+$'", name='ck_sequence_bases'),
        UniqueConstraint('file_id', 'label', name='uq_sequence_file_label'),
        Index('ix_sequence_accession_version', 'accession', 'accession_version'),
    )

class AnalysisJob(Identified, Base):
    __tablename__ = 'analysis_jobs'
    project_id: Mapped[UUID | None] = mapped_column(ForeignKey('research_projects.id', ondelete='RESTRICT'), index=True)
    comparison_id: Mapped[UUID | None] = mapped_column(ForeignKey('simulation_comparisons.id', ondelete='RESTRICT'), index=True)
    comparison_condition: Mapped[int | None] = mapped_column(Integer)
    comparison_repeat: Mapped[int | None] = mapped_column(Integer)
    input_file_id: Mapped[UUID] = mapped_column(ForeignKey('sequence_files.id', ondelete='RESTRICT'), index=True)
    algorithm: Mapped[str] = mapped_column(String(100), index=True)
    parameters: Mapped[dict] = mapped_column(JSONB, default=dict)
    software_versions: Mapped[dict] = mapped_column(JSONB, default=dict)
    status: Mapped[str] = mapped_column(String(20), default='pending', index=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    error: Mapped[str | None] = mapped_column(Text)
    result: Mapped[dict | None] = mapped_column(JSONB)
    __table_args__ = (CheckConstraint("status IN ('pending','running','completed','failed','interrupted')", name='ck_job_status'), CheckConstraint("status != 'completed' OR (result IS NOT NULL AND finished_at IS NOT NULL)", name='ck_completed_job_result'), CheckConstraint('finished_at IS NULL OR started_at IS NULL OR finished_at >= started_at', name='ck_job_timing'),
        CheckConstraint('(comparison_id IS NULL AND comparison_condition IS NULL AND comparison_repeat IS NULL) OR (comparison_id IS NOT NULL AND comparison_condition IS NOT NULL AND comparison_repeat IS NOT NULL AND comparison_condition >= 0 AND comparison_repeat >= 0)', name='ck_job_comparison_coordinates'),
        UniqueConstraint('comparison_id', 'comparison_condition', 'comparison_repeat', name='uq_job_comparison_run'))

class JobSequence(Base):
    __tablename__ = 'job_sequences'
    job_id: Mapped[UUID] = mapped_column(ForeignKey('analysis_jobs.id', ondelete='CASCADE'), primary_key=True)
    position: Mapped[int] = mapped_column(Integer, primary_key=True)
    sequence_id: Mapped[UUID] = mapped_column(ForeignKey('gene_sequences.id', ondelete='RESTRICT'), index=True)
    __table_args__ = (CheckConstraint('position >= 0', name='ck_job_sequence_position'),)

class AlignmentResult(Identified, Base):
    __tablename__ = 'alignment_results'
    job_id: Mapped[UUID] = mapped_column(ForeignKey('analysis_jobs.id', ondelete='RESTRICT'), unique=True)
    method: Mapped[str] = mapped_column(String(100))
    parameters: Mapped[dict] = mapped_column(JSONB)
    statistics: Mapped[dict] = mapped_column(JSONB)
    relative_path: Mapped[str] = mapped_column(Text, unique=True)
    sha256: Mapped[str] = mapped_column(String(64))

class PhylogeneticTree(Identified, Base):
    __tablename__ = 'phylogenetic_trees'
    job_id: Mapped[UUID] = mapped_column(ForeignKey('analysis_jobs.id', ondelete='RESTRICT'), index=True)
    alignment_id: Mapped[UUID] = mapped_column(ForeignKey('alignment_results.id', ondelete='RESTRICT'), index=True)
    method: Mapped[str] = mapped_column(String(100))
    parameters: Mapped[dict] = mapped_column(JSONB)
    newick: Mapped[str] = mapped_column(Text)
    relative_path: Mapped[str] = mapped_column(Text, unique=True)
    sha256: Mapped[str] = mapped_column(String(64))
    rooted: Mapped[bool] = mapped_column(Boolean, default=False)

class ReconstructionExperiment(Identified, Base):
    __tablename__ = 'reconstruction_experiments'
    job_id: Mapped[UUID] = mapped_column(ForeignKey('analysis_jobs.id', ondelete='RESTRICT'), unique=True)
    reference_sequence_id: Mapped[UUID] = mapped_column(ForeignKey('gene_sequences.id', ondelete='RESTRICT'), index=True)
    evidence_type: Mapped[str] = mapped_column(String(20), default='SIMULATION')
    random_seed: Mapped[int] = mapped_column(BigInteger)
    parameters: Mapped[dict] = mapped_column(JSONB)
    metrics: Mapped[dict] = mapped_column(JSONB)
    consensus_path: Mapped[str] = mapped_column(Text, unique=True)
    __table_args__ = (CheckConstraint("evidence_type = 'SIMULATION'", name='ck_reconstruction_simulation'),)

class ResearchArtifact(Identified, Base):
    __tablename__ = 'research_artifacts'
    job_id: Mapped[UUID] = mapped_column(ForeignKey('analysis_jobs.id', ondelete='RESTRICT'), index=True)
    kind: Mapped[str] = mapped_column(String(60))
    filename: Mapped[str] = mapped_column(String(160))
    relative_path: Mapped[str] = mapped_column(Text, unique=True)
    byte_size: Mapped[int] = mapped_column(BigInteger)
    sha256: Mapped[str] = mapped_column(String(64))
    media_type: Mapped[str] = mapped_column(String(100))
    __table_args__ = (CheckConstraint('byte_size > 0', name='ck_artifact_size'),)

class User(Base):
    """账号体系：用户名 + scrypt 哈希密码。公开注册，注册后自动登录。"""
    __tablename__ = 'users'
    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    username: Mapped[str] = mapped_column(String(40), unique=True)
    display_name: Mapped[str] = mapped_column(String(80), default='')
    password_hash: Mapped[str] = mapped_column(Text)
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        CheckConstraint("username ~ '^[a-z0-9_]{3,40}$'", name='ck_user_username'),
    )

class StatDataset(Base):
    """统计模块的数据集：原始 CSV 的哈希 + 解析后的列信息与行数据。"""
    __tablename__ = 'stat_datasets'
    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(120))
    filename: Mapped[str] = mapped_column(String(200))
    sha256: Mapped[str] = mapped_column(String(64))
    n_rows: Mapped[int] = mapped_column(Integer)
    columns: Mapped[list] = mapped_column(JSONB)
    rows: Mapped[list] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
