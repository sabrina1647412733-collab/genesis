"""Research organisation and bounded repeated simulations; reuses existing jobs/algorithms."""
import csv
import io
import json
from statistics import mean, stdev
from typing import Annotated
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import select, func
from sqlalchemy.orm import Session
from .db import get_db
from . import models as m
from .repository import get, row, store_fasta, create_job, computation_lock, _execute_job, artifact, now

router = APIRouter(prefix='/api')
DB = Annotated[Session, Depends(get_db)]
METRICS = ('accuracy_on_called_sites', 'correct_fraction_all_sites', 'coverage_fraction', 'read_coverage_fraction')

class ManualSubject(BaseModel):
    common_name: str = Field(min_length=1, max_length=120)
    scientific_name: str = Field(min_length=1, max_length=200)
    evolutionary_period: str = Field(min_length=1, max_length=100)
    taxonomy: str = Field(min_length=1, max_length=500)
    notes: str = Field(default='', max_length=10000)

    @field_validator('common_name', 'scientific_name', 'evolutionary_period', 'taxonomy', 'notes', mode='before')
    @classmethod
    def trim(cls, value):
        return value.strip() if isinstance(value, str) else value

class StartProject(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str = Field(default='', max_length=10000)
    species_id: UUID | None = None
    manual_subject: ManualSubject | None = None

    @model_validator(mode='after')
    def one_subject(self):
        if (self.species_id is None) == (self.manual_subject is None):
            raise ValueError('选择一个已有恐龙或填写一个未核验研究对象，两者不能同时提供')
        return self

@router.post('/projects/start', status_code=201)
def start_project(data: StartProject, db: DB):
    if data.manual_subject:
        value = data.manual_subject
        if db.scalar(select(m.Species.id).where(func.lower(m.Species.scientific_name) == value.scientific_name.lower())):
            raise HTTPException(409, '该学名已存在，请从已有档案选择；不会覆盖原资料')
        source = db.scalar(select(m.DataSource).where(m.DataSource.name == 'GENESIS / user-submitted unverified'))
        if not source:
            source = m.DataSource(name='GENESIS / user-submitted unverified', url='urn:genesis:user-submitted',
                                  kind='USER_UNVERIFIED', license_note='用户手动录入，未经分类或文献核验')
            db.add(source); db.flush()
        species = m.Species(common_name=value.common_name, scientific_name=value.scientific_name,
            evolutionary_period=value.evolutionary_period, taxonomy=value.taxonomy, research_notes=value.notes,
            is_non_avian_dinosaur=True, dna_evidence='NO_VERIFIED_DNA', source_id=source.id,
            taxon_rank='species' if len(value.scientific_name.split()) > 1 else 'genus',
            uncertainty='用户手动录入 · 未核验；不表示正式分类或真实 DNA 证据')
        db.add(species); db.flush()
    else:
        species = get(db, m.Species, data.species_id)
        if not species.is_non_avian_dinosaur:
            raise HTTPException(422, '请选择恐龙档案作为研究对象；现代 DNA 请在实验输入中选择')
        source = get(db, m.DataSource, species.source_id)
    snapshot = {'species_id': str(species.id), 'common_name': species.common_name,
        'scientific_name': species.scientific_name, 'evolutionary_period': species.evolutionary_period,
        'taxonomy': species.taxonomy, 'notes': species.research_notes,
        'verification': 'USER_UNVERIFIED' if source.kind == 'USER_UNVERIFIED' else 'SOURCED_CATALOGUE',
        'source': {'name': source.name, 'url': source.url}, 'dna_evidence': species.dna_evidence,
        'captured_at': now().isoformat()}
    project = m.ResearchProject(title=data.title or f'{species.common_name or species.scientific_name}研究',
        description=data.description, species_id=species.id, subject_snapshot=snapshot)
    db.add(project); db.commit()
    return row(project)

@router.get('/projects/{ident}')
def project_detail(ident: UUID, db: DB):
    project = get(db, m.ResearchProject, ident)
    counts = db.execute(select(m.AnalysisJob.algorithm, m.AnalysisJob.status, func.count())
        .where(m.AnalysisJob.project_id == ident).group_by(m.AnalysisJob.algorithm, m.AnalysisJob.status)).all()
    return {**row(project), 'job_counts': [{'algorithm': a, 'status': s, 'count': n} for a, s, n in counts]}

@router.get('/projects/{ident}/record')
def project_record(ident: UUID, db: DB):
    project = get(db, m.ResearchProject, ident)
    jobs = list(db.scalars(select(m.AnalysisJob).where(m.AnalysisJob.project_id == ident)
        .order_by(m.AnalysisJob.created_at, m.AnalysisJob.id)))
    ids = [j.id for j in jobs]
    artifacts = [row(a) for a in db.scalars(select(m.ResearchArtifact).where(m.ResearchArtifact.job_id.in_(ids)))] if ids else []
    return {'project': row(project), 'exported_at': now(),
        'scope': '研究对象不等于 DNA 来源；实际 DNA 身份和来源见各任务的 result.sources 与 input_sequences',
        'jobs': [row(j) for j in jobs], 'artifacts': artifacts,
        'input_sequences': [row(s, ('bases',)) for s in db.scalars(select(m.GeneSequence)
            .join(m.JobSequence, m.JobSequence.sequence_id == m.GeneSequence.id)
            .where(m.JobSequence.job_id.in_(ids)).distinct())] if ids else [],
        'comparisons': [row(c) for c in db.scalars(select(m.SimulationComparison).where(m.SimulationComparison.project_id == ident))]}

class Condition(BaseModel):
    coverage: int = Field(default=10, ge=1, le=100)
    fragment_length: int = Field(default=60, ge=10, le=500)
    error_rate: float = Field(default=.01, ge=0, le=.25)
    damage_rate: float = Field(default=.1, ge=0, le=1)

class ComparisonInput(BaseModel):
    reference_sequence_id: UUID
    project_id: UUID | None = None
    conditions: list[Condition] = Field(min_length=2, max_length=6)
    repeats: int = Field(default=3, ge=1, le=5)
    base_seed: int = Field(default=42, ge=0, le=2147483647)

    @model_validator(mode='after')
    def bounded(self):
        runs = len(self.conditions) * self.repeats
        if runs > 20 or self.base_seed + runs - 1 > 2147483647:
            raise ValueError('最多 20 次模拟，随机种子不得超出 32 位正整数范围')
        return self

def comparison_detail(db, comparison):
    jobs = db.scalars(select(m.AnalysisJob).where(m.AnalysisJob.comparison_id == comparison.id)
        .order_by(m.AnalysisJob.comparison_condition, m.AnalysisJob.comparison_repeat))
    files = db.scalars(select(m.ResearchArtifact).join(m.AnalysisJob, m.AnalysisJob.id == m.ResearchArtifact.job_id)
        .where(m.AnalysisJob.comparison_id == comparison.id, m.ResearchArtifact.kind == 'comparison'))
    return {**row(comparison), 'runs': [row(j, ('result',)) for j in jobs], 'artifacts': [row(a) for a in files]}

@router.post('/comparisons', status_code=201)
def create_comparison(data: ComparisonInput, db: DB):
    reference = get(db, m.GeneSequence, data.reference_sequence_id)
    if data.project_id: get(db, m.ResearchProject, data.project_id)
    if reference.sequence_length > 5000:
        raise HTTPException(422, '模拟参考序列最长 5000 bp')
    # Bound actual inner-loop work, not only the number of API requests.
    work = sum(max(1, round(c.coverage * reference.sequence_length / min(c.fragment_length, reference.sequence_length)))
        * min(c.fragment_length, reference.sequence_length) * data.repeats for c in data.conditions)
    if work > 2_000_000:
        raise HTTPException(422, '该批次超过 200 万模拟碱基预算，请减少覆盖度、组数或重复次数')
    config = data.model_dump(mode='json')
    config['estimated_simulated_bases'] = work
    comparison = m.SimulationComparison(project_id=data.project_id, reference_sequence_id=reference.id,
        parameters=config, status='pending')
    db.add(comparison); db.flush()
    file, _, _ = store_fasta(db, f'>{reference.label}\n{reference.bases}\n', 'comparison-reference.fasta')
    for group, condition in enumerate(data.conditions):
        for repeat in range(data.repeats):
            seed = data.base_seed + group * data.repeats + repeat
            create_job(db, file, [reference], 'reconstruction', {**condition.model_dump(), 'seed': seed}, data.project_id,
                commit=False, comparison_id=comparison.id, comparison_condition=group, comparison_repeat=repeat)
    db.commit()
    return comparison_detail(db, comparison)

@router.get('/comparisons')
def comparisons(db: DB, project_id: UUID | None = None, limit: int = Query(50, ge=1, le=100)):
    query = select(m.SimulationComparison)
    if project_id: query = query.where(m.SimulationComparison.project_id == project_id)
    return [row(c) for c in db.scalars(query.order_by(m.SimulationComparison.created_at.desc()).limit(limit))]

@router.get('/comparisons/{ident}')
def get_comparison(ident: UUID, db: DB):
    return comparison_detail(db, get(db, m.SimulationComparison, ident))

def summarize(comparison, jobs, reference):
    groups = []
    for index, params in enumerate(comparison.parameters['conditions']):
        group = [j for j in jobs if j.comparison_condition == index]
        metrics = {}
        for metric in METRICS:
            values = [j.result['simulation']['metrics'][metric] for j in group]
            values = [v for v in values if v is not None]
            metrics[metric] = {'n': len(values), 'mean': mean(values) if values else None,
                'sample_sd': stdev(values) if len(values) > 1 else None,
                'min': min(values) if values else None, 'max': max(values) if values else None}
        groups.append({'index': index, 'parameters': params, 'metrics': metrics,
            'runs': [{'job_id': str(j.id), 'seed': j.parameters['seed'], 'duration_seconds': j.result['duration_seconds'],
                      'metrics': j.result['simulation']['metrics']} for j in group]})
    explanations = []
    for group in groups:
        accuracy = group['metrics']['accuracy_on_called_sites']
        coverage = group['metrics']['coverage_fraction']
        a = '无可评估位点' if accuracy['mean'] is None else f"已调用位点准确率均值 {accuracy['mean']:.2%}"
        sd = '重复不足，无法估计标准差' if accuracy['sample_sd'] is None else f"样本标准差 {accuracy['sample_sd'] * 100:.3f} 个百分点"
        explanations.append(f"条件 {group['index']+1}：{a}，{sd}；有效碱基覆盖比例均值 {coverage['mean']:.2%}。")
    comparable = [g for g in groups if g['metrics']['correct_fraction_all_sites']['mean'] is not None]
    best = max(comparable, key=lambda g: g['metrics']['correct_fraction_all_sites']['mean']) if comparable else None
    if best:
        explanations.append(f"本批次条件 {best['index']+1} 的全参考位点正确比例均值最高（并列时列出首组）；这只是本次有限重复的描述，不是显著性检验或最优参数证明。")
    varying = [key for key in ('coverage', 'fragment_length', 'error_rate', 'damage_rate')
               if len({g['parameters'][key] for g in groups}) > 1]
    explanations.append('变化参数：' + ('、'.join(varying) if varying else '无，仅比较独立种子的重复波动') + '；多个参数同时变化时不能归因于单一因素。')
    explanations.append('教学模拟使用已知片段位置；不是真实古 DNA 恢复，更不表示研究对象具有已测得的恐龙 DNA。')
    return {'classification': 'SIMULATION', 'reference': {'sequence_id': str(reference.id), 'label': reference.label,
        'sha256': reference.sha256, 'evidence_type': reference.evidence_type,
        'accession': reference.accession, 'accession_version': reference.accession_version,
        'retrieved_at': reference.retrieved_at.isoformat() if reference.retrieved_at else None, 'provenance': reference.provenance},
        'groups': groups, 'explanations': explanations,
        'aggregation': 'arithmetic mean; sample standard deviation (n-1); null values excluded with n reported; n<2 SD=null',
        'seed_policy': 'base_seed + zero_based_condition * repeats + zero_based_repeat'}

@router.post('/comparisons/{ident}/run')
def run_comparison(ident: UUID, db: DB):
    comparison = get(db, m.SimulationComparison, ident)
    with computation_lock(db):
        db.refresh(comparison, with_for_update=True)
        if comparison.status != 'pending':
            db.rollback(); raise HTTPException(409, '仅可运行 pending 对比实验；重复研究请创建新对比')
        comparison.status = 'running'; comparison.started_at = now(); db.commit()
        try:
            jobs = list(db.scalars(select(m.AnalysisJob).where(m.AnalysisJob.comparison_id == ident)
                .order_by(m.AnalysisJob.comparison_condition, m.AnalysisJob.comparison_repeat)))
            for job in jobs: _execute_job(db, job)
            summary = summarize(comparison, jobs, get(db, m.GeneSequence, comparison.reference_sequence_id))
            artifact(db, jobs[0], json.dumps(summary, ensure_ascii=False, indent=2), 'comparison', 'comparison-summary.json', 'application/json')
            artifact(db, jobs[0], '# SIMULATION 对比实验\n\n' + '\n\n'.join(summary['explanations']), 'comparison', 'comparison-summary.md', 'text/markdown')
            output = io.StringIO(); writer = csv.writer(output)
            writer.writerow(['condition', 'coverage', 'fragment_length', 'damage_rate', 'error_rate', 'metric', 'n', 'mean', 'sample_sd', 'min', 'max'])
            for group in summary['groups']:
                p = group['parameters']
                for key, metric in group['metrics'].items():
                    writer.writerow([group['index']+1, p['coverage'], p['fragment_length'], p['damage_rate'], p['error_rate'], key,
                        *[metric[k] for k in ('n', 'mean', 'sample_sd', 'min', 'max')]])
            artifact(db, jobs[0], output.getvalue(), 'comparison', 'comparison-summary.csv', 'text/csv')
            comparison.summary = summary; comparison.status = 'completed'; comparison.finished_at = now(); db.commit()
        except Exception:
            db.rollback()
            comparison = get(db, m.SimulationComparison, ident)
            comparison.status = 'failed'; comparison.finished_at = now()
            comparison.error = '对比未全部完成；已完成子任务保留，可在研究成果查看。请新建对比重试。'
            db.commit()
            raise HTTPException(503, {'message': comparison.error, 'comparison_id': str(ident)}) from None
    return comparison_detail(db, comparison)
