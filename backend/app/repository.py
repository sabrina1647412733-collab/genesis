from datetime import datetime, timezone
from pathlib import PureWindowsPath
from uuid import UUID
import csv
import hashlib
import io
import json
from importlib.metadata import version
from contextlib import contextmanager
from fastapi import HTTPException
from sqlalchemy import select, text as sql_text
from sqlalchemy.orm import Session
from . import models as m
from .analysis import analyze
from .evolution import evolution
from .simulation import reconstruct
from .storage import write_file, verified_file

def now(): return datetime.now(timezone.utc)

def get(session, model, ident):
    item = session.get(model, ident)
    if item is None: raise HTTPException(404, '记录不存在')
    return item

def row(item, exclude=()):
    return {c.name: getattr(item, c.name) for c in item.__table__.columns if c.name not in exclude}

def store_fasta(session: Session, text, filename='input.fasta'):
    if not filename or len(filename)>180 or PureWindowsPath(filename).name != filename or '/' in filename or any(ord(c)<32 for c in filename):
        raise ValueError('上传文件名不能含目录、控制字符或超过 180 字符')
    raw = text.encode('utf-8')
    if len(raw)>200000: raise ValueError('FASTA 文件不能超过 200 KB')
    stats = analyze(text)
    digest = hashlib.sha256(raw).hexdigest()
    # Reuse only a byte-identical file; canonical annotated cache remains traceable.
    existing = session.scalar(select(m.SequenceFile).where(m.SequenceFile.sha256 == digest).order_by(m.SequenceFile.created_at).limit(1))
    if existing:
        verified_file(existing.relative_path, existing.sha256)
        return existing, list(session.scalars(select(m.GeneSequence).where(m.GeneSequence.file_id == existing.id).order_by(m.GeneSequence.created_at, m.GeneSequence.label))), stats
    key, size, digest = write_file(session, raw, 'sequences', '.fasta')
    file = m.SequenceFile(original_name=filename, relative_path=key, byte_size=size, sha256=digest)
    session.add(file); session.flush()
    sequences = []
    for r in stats['records']:
        seq = m.GeneSequence(file_id=file.id, label=r['id'], sequence_length=r['length'], bases=r['sequence'],
                             sha256=hashlib.sha256(r['sequence'].encode()).hexdigest(), evidence_type='USER_PROVIDED')
        verified=session.scalar(select(m.GeneSequence).where(m.GeneSequence.label==seq.label,
            m.GeneSequence.sha256==seq.sha256,m.GeneSequence.evidence_type=='REAL_DATA').limit(1))
        if verified:
            for field in ['species_id','source_id','gene_name','accession','accession_version','retrieved_at','provenance']:
                setattr(seq,field,getattr(verified,field))
            seq.provenance={k:v for k,v in verified.provenance.items() if k not in {'dataset','dataset_order'}}
            seq.provenance['matches_sequence_id']=str(verified.id)
            seq.evidence_type='REAL_DATA'
        session.add(seq); sequences.append(seq)
    session.flush()
    return file, sequences, stats

def source_manifest(session, sequences, fasta_hash):
    if not sequences or any(s.evidence_type != 'REAL_DATA' for s in sequences): return None
    rows = []
    for seq in sequences:
        species = get(session, m.Species, seq.species_id)
        source = get(session, m.DataSource, seq.source_id)
        rows.append({**seq.provenance, 'id': seq.label, 'accession': f'{seq.accession}.{seq.accession_version}',
                     'organism': species.scientific_name, 'gene': seq.gene_name, 'length': seq.sequence_length,
                     'source': seq.provenance.get('source_url', source.url), 'retrieved_at': seq.retrieved_at.isoformat()})
    return {'title': '现代鸟类线粒体 COX1', 'classification': 'REAL DATA', 'records': rows, 'fasta_sha256': fasta_hash}

def create_job(session, file, sequences, algorithm, parameters, project_id=None, *, commit=True, **group):
    if project_id:
        project = get(session, m.ResearchProject, project_id)
        parameters = {**parameters, 'research_context': {'project_id': str(project.id), 'title': project.title,
            'subject': project.subject_snapshot, 'scope': '研究对象组织实验，不表示输入 DNA 来自该恐龙'}}
    job = m.AnalysisJob(project_id=project_id, input_file_id=file.id, algorithm=algorithm,
                        parameters=parameters, status='pending', **group)
    session.add(job); session.flush()
    # Match original FASTA order, never database insertion or accession ordering.
    text = verified_file(file.relative_path, file.sha256).read_text(encoding='utf-8')
    order = {r['id']: i for i, r in enumerate(analyze(text)['records'])}
    for seq in sequences:
        session.add(m.JobSequence(job_id=job.id, sequence_id=seq.id, position=order[seq.label]))
    if commit: session.commit()
    else: session.flush()
    return job

def artifact(session, job, content, kind, filename, media_type):
    data = content.encode('utf-8') if isinstance(content,str) else content
    suffix = '.'+filename.rsplit('.',1)[-1]
    key, size, sha = write_file(session, data, 'artifacts', suffix)
    item = m.ResearchArtifact(job_id=job.id, kind=kind, filename=filename, relative_path=key,
                              byte_size=size, sha256=sha, media_type=media_type)
    session.add(item); session.flush()
    return item

@contextmanager
def computation_lock(session):
    # Dedicated connection keeps the lock across status commits and across API workers.
    with session.bind.connect() as lock:
        if not lock.execute(sql_text('SELECT pg_try_advisory_lock(743675001)')).scalar():
            raise HTTPException(429,'已有科研计算在运行，任务已保留，请稍后重试')
        try: yield
        finally:
            lock.execute(sql_text('SELECT pg_advisory_unlock(743675001)'));lock.commit()

def execute_job(session, job):
    if job.comparison_id:
        raise HTTPException(409, '对比实验的子任务须从对比实验统一运行，防止汇总失效')
    with computation_lock(session): return _execute_job(session, job)

def _execute_job(session, job):
    # Row-level lock prevents two requests from running the same persisted job.
    session.refresh(job, with_for_update=True)
    if job.status != 'pending':
        session.rollback(); raise HTTPException(409, '仅可运行 pending 状态任务')
    job.status='running'; job.started_at=now(); session.commit()
    try:
        file = get(session, m.SequenceFile, job.input_file_id)
        text = verified_file(file.relative_path, file.sha256).read_text(encoding='utf-8')
        result = analyze(text)
        seq_ids = list(session.scalars(select(m.JobSequence.sequence_id).where(m.JobSequence.job_id==job.id).order_by(m.JobSequence.position)))
        sequences = [get(session,m.GeneSequence,s) for s in seq_ids]
        sources = source_manifest(session, sequences, file.sha256)
        if sources: result.update(classification='REAL DATA', sources=sources)
        if job.algorithm == 'evolution':
            if not job.parameters.get('homologous_confirmed'): raise ValueError('须确认同源、同方向及可比区段')
            distance_model = job.parameters.get('distance_model', 'p-distance')
            outgroup = job.parameters.get('outgroup') or None
            e = evolution(result['records'], distance_model=distance_model, outgroup=outgroup); result['evolution']=e
            result['classification'] = 'REAL DATA / MODEL INFERENCE' if sources else 'MODEL INFERENCE / USER PROVIDED'
            root_warn = f'已按外群 {e["outgroup"]} 定根，定根方向依赖外群先验假设' if e['rooted'] else '无根树不表示演化方向'
            result['warnings']=[f'单基因树不代表完整物种树；{root_warn}；不能自动证明同源性']
            aligned = artifact(session,job,e['aligned_fasta'],'alignment','alignment.fasta','text/x-fasta')
            alignment = m.AlignmentResult(job_id=job.id,method='MAFFT',parameters={'arguments':e['arguments'],'version':e['mafft_version']},
                statistics={k:e[k] for k in ['alignment_length','valid_sites','excluded_sites','conserved_sites','variable_sites','model','missing_policy']},
                relative_path=aligned.relative_path,sha256=aligned.sha256)
            session.add(alignment); session.flush()
            tree_file = artifact(session,job,e['newick'],'tree','tree.nwk','text/plain')
            tree = m.PhylogeneticTree(job_id=job.id,alignment_id=alignment.id,method='Neighbor Joining',
                parameters={'distance':e['distance_model'],'missing_policy':e['missing_policy'],'taxon_mapping':e['taxon_mapping'],'bootstrap':e['bootstrap']['replicates'],'outgroup':e['outgroup'],'ts_tv_ratio':e['ts_tv_ratio']},
                newick=e['newick'],relative_path=tree_file.relative_path,sha256=tree_file.sha256,rooted=e['rooted'])
            session.add(tree); session.flush(); result['tree_id']=str(tree.id)
            out=io.StringIO();writer=csv.writer(out);writer.writerow(['sequence',*e['names']])
            for name, values in zip(e['names'],e['matrix']): writer.writerow([safe_csv(name),*values])
            artifact(session,job,out.getvalue(),'distance','distance.csv','text/csv')
        elif job.algorithm == 'reconstruction':
            if len(sequences)!=1: raise ValueError('模拟重建需要恰好一条参考序列')
            if sequences[0].sequence_length>5000:raise ValueError('模拟参考序列最长 5000 bp')
            p=job.parameters
            sim=reconstruct(sequences[0].bases,p['seed'],p['coverage'],p['fragment_length'],p['error_rate'],p['damage_rate'])
            result.update(classification='SIMULATION',simulation=sim)
            consensus=artifact(session,job,'>SIMULATION_consensus\n'+sim['consensus']+'\n','simulation_consensus','SIMULATION-consensus.fasta','text/x-fasta')
            experiment=m.ReconstructionExperiment(job_id=job.id,reference_sequence_id=sequences[0].id,random_seed=p['seed'],
                parameters=p,metrics=sim['metrics'],consensus_path=consensus.relative_path)
            session.add(experiment);session.flush();result['reconstruction_id']=str(experiment.id)
        elif job.algorithm != 'statistics': raise ValueError('不支持的算法')
        result['job_id']=str(job.id)
        result['project_id']=str(job.project_id) if job.project_id else None
        result['research_context']=job.parameters.get('research_context')
        result['software']={n:version(n) for n in ['biopython','fastapi','sqlalchemy']}
        result['duration_seconds']=round((now()-job.started_at).total_seconds(),3)
        out=io.StringIO();writer=csv.writer(out);writer.writerow(['sequence','length','gc_percent','A','C','G','T','N'])
        for r in result['records']:writer.writerow([safe_csv(r['id']),r['length'],r['gc_percent'],*[r['counts'][b] for b in 'ACGTN']])
        artifact(session,job,out.getvalue(),'statistics','statistics.csv','text/csv')
        artifact(session,job,json.dumps(result,ensure_ascii=False,indent=2),'report','experiment.json','application/json')
        job.status='completed';job.result=result;job.finished_at=now();job.software_versions=result['software']
        session.commit()
        return result
    except Exception as exc:
        session.rollback()
        job=session.get(m.AnalysisJob,job.id);job.status='failed';job.finished_at=now()
        job.error=str(exc)[:500] if isinstance(exc,(ValueError,RuntimeError)) else '计算或文件保存失败，请检查服务日志与存储状态'
        session.commit()
        if isinstance(exc,HTTPException): raise
        raise HTTPException(422 if isinstance(exc,ValueError) else 503, {'message':job.error,'job_id':str(job.id)}) from None

def safe_csv(value):
    return "'"+value if value.startswith(('=','+','-','@','\t','\r')) else value
