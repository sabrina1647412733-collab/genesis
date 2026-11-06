from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, HttpUrl
from sqlalchemy import select, delete, func, cast, String, or_
from sqlalchemy.orm import Session
from .db import get_db
from . import models as m
from .repository import get, row, store_fasta, create_job, execute_job
from .storage import verified_file
from .repository import artifact
import json
import struct
import re
import io
import zipfile

router=APIRouter(prefix='/api')
DB=Annotated[Session,Depends(get_db)]

class SourceInput(BaseModel):
    name: str=Field(min_length=1,max_length=200)
    url: HttpUrl
    kind: str=Field(min_length=1,max_length=40)
    license_note: str|None=None

class SpeciesInput(BaseModel):
    scientific_name: str=Field(min_length=1,max_length=200)
    common_name: str=Field(default='',max_length=120)
    taxonomy: str=''
    evolutionary_period: str|None=Field(default=None,max_length=100)
    region: str|None=Field(default=None,max_length=200)
    is_non_avian_dinosaur: bool=False
    dna_evidence: str=Field(min_length=1,max_length=500)
    research_notes: str=''
    source_id: UUID

class SpecimenInput(BaseModel):
    species_id: UUID
    catalog_number: str=Field(min_length=1,max_length=160)
    institution: str=Field(min_length=1,max_length=200)
    discovery_location: str=Field(min_length=1,max_length=2000)
    geological_age: str=Field(min_length=1,max_length=160)
    literature: list[HttpUrl]=Field(min_length=1,max_length=30)
    source_id: UUID

class ProjectInput(BaseModel):
    title: str=Field(min_length=1,max_length=200)
    description: str=Field(default='',max_length=10000)

class SequenceMetadata(BaseModel):
    file_id: UUID
    label: str=Field(min_length=1,max_length=120)
    species_id: UUID|None=None
    gene_name: str|None=Field(default=None,max_length=60)
    source_id: UUID|None=None
    accession: str|None=Field(default=None,pattern=r'^[A-Za-z][A-Za-z0-9_]{1,79}$')
    accession_version: int|None=Field(default=None,gt=0)
    retrieved_at: datetime|None=None
    evidence_type: Literal['USER_PROVIDED','REAL_DATA']='USER_PROVIDED'

class SimulationParameters(BaseModel):
    seed: int=Field(default=42,ge=0,le=2147483647)
    coverage: int=Field(default=10,ge=1,le=100)
    fragment_length: int=Field(default=60,ge=10,le=500)
    error_rate: float=Field(default=.01,ge=0,le=.25)
    damage_rate: float=Field(default=.1,ge=0,le=1)

class JobInput(BaseModel):
    file_id: UUID
    project_id: UUID|None=None
    algorithm: Literal['statistics','evolution','reconstruction']='statistics'
    homologous_confirmed: bool=False
    simulation: SimulationParameters=Field(default_factory=SimulationParameters)

class ReconstructionInput(SimulationParameters):
    reference_sequence_id: UUID
    project_id: UUID|None=None

def commit(session,item):
    session.add(item);session.commit();session.refresh(item);return row(item)

def validate_species(session,data):
    get(session,m.DataSource,data.source_id)
    if data.is_non_avian_dinosaur and data.dna_evidence != 'NO_VERIFIED_DNA':
        raise HTTPException(422,'非鸟类恐龙必须标注 NO_VERIFIED_DNA')

@router.get('/sources')
def sources(db:DB):return list(db.scalars(select(m.DataSource).order_by(m.DataSource.name)))

@router.post('/sources',status_code=201)
def add_source(data:SourceInput,db:DB):return commit(db,m.DataSource(**data.model_dump(mode='json')))

@router.put('/sources/{ident}')
def edit_source(ident:UUID,data:SourceInput,db:DB):
    source=get(db,m.DataSource,ident)
    if db.scalar(select(m.GeneSequence.id).where(m.GeneSequence.source_id==ident).limit(1)):
        raise HTTPException(409,'已有序列引用此来源，不能改写历史来源；请创建新来源版本')
    for k,v in data.model_dump(mode='json').items():setattr(source,k,v)
    return commit(db,source)

@router.get('/species')
def species(db:DB,q:str='',period:str|None=None,clade:str|None=None,region:str|None=None,rank:str|None=None,non_avian:bool|None=None,limit:int=Query(100,ge=1,le=200),offset:int=Query(0,ge=0)):
    query=select(m.Species)
    if q:
        needle=f'%{q}%'
        query=query.where(m.Species.scientific_name.ilike(needle)|m.Species.common_name.ilike(needle)|m.Species.taxonomy.ilike(needle)|m.Species.region.ilike(needle))
    if period:query=query.where(m.Species.evolutionary_period.ilike(f'%{period}%'))
    if clade:query=query.where(m.Species.clade==clade)
    if region:query=query.where(m.Species.region.ilike(f'%{region}%'))
    if rank:query=query.where(m.Species.taxon_rank==rank)
    if non_avian is not None:query=query.where(m.Species.is_non_avian_dinosaur==non_avian)
    items=list(db.scalars(query.order_by(m.Species.scientific_name).limit(limit).offset(offset)))
    # Load every referenced source in one query instead of one SELECT per species.
    source_ids={s.source_id for s in items}
    sources={s.id:row(s) for s in db.scalars(select(m.DataSource).where(m.DataSource.id.in_(source_ids)))} if source_ids else {}
    return [{**row(s),'source':sources.get(s.source_id)} for s in items]

@router.get('/species/facets')
def species_facets(db:DB,non_avian:bool|None=None):
    conditions=[m.Species.is_non_avian_dinosaur==non_avian] if non_avian is not None else []
    def grouped(column):
        statement=select(column,func.count()).where(*conditions).where(column.is_not(None)).group_by(column)
        return [{'name':name,'count':count} for name,count in db.execute(statement)]
    total=db.scalar(select(func.count()).select_from(m.Species).where(*conditions)) or 0
    return {'total':total,'clades':grouped(m.Species.clade),'periods':grouped(m.Species.evolutionary_period),
            'regions':grouped(m.Species.region),'ranks':grouped(m.Species.taxon_rank)}

@router.get('/species/{ident}')
def species_detail(ident:UUID,db:DB):
    s=get(db,m.Species,ident)
    return {**row(s),'source':row(get(db,m.DataSource,s.source_id)),
            'specimens':list(db.scalars(select(m.Specimen).where(m.Specimen.species_id==ident)))}

@router.post('/species',status_code=201)
def add_species(data:SpeciesInput,db:DB):
    validate_species(db,data);return commit(db,m.Species(**data.model_dump()))

@router.put('/species/{ident}')
def edit_species(ident:UUID,data:SpeciesInput,db:DB):
    validate_species(db,data);s=get(db,m.Species,ident)
    if data.is_non_avian_dinosaur and db.scalar(select(m.GeneSequence.id).where(m.GeneSequence.species_id==ident,m.GeneSequence.evidence_type=='REAL_DATA').limit(1)):
        raise HTTPException(409,'此物种已有关联真实序列，不能改为非鸟类恐龙')
    for k,v in data.model_dump().items():setattr(s,k,v)
    return commit(db,s)

@router.get('/specimens')
def specimens(db:DB,species_id:UUID|None=None,limit:int=Query(100,ge=1,le=200)):
    query=select(m.Specimen)
    if species_id:query=query.where(m.Specimen.species_id==species_id)
    return list(db.scalars(query.order_by(m.Specimen.created_at.desc()).limit(limit)))

@router.post('/specimens',status_code=201)
def add_specimen(data:SpecimenInput,db:DB):
    get(db,m.Species,data.species_id);get(db,m.DataSource,data.source_id)
    values=data.model_dump();values['literature']=[str(u) for u in data.literature]
    return commit(db,m.Specimen(**values))

@router.put('/specimens/{ident}')
def edit_specimen(ident:UUID,data:SpecimenInput,db:DB):
    get(db,m.Species,data.species_id);get(db,m.DataSource,data.source_id);s=get(db,m.Specimen,ident)
    values=data.model_dump();values['literature']=[str(u) for u in data.literature]
    for k,v in values.items():setattr(s,k,v)
    return commit(db,s)

@router.get('/projects')
def projects(db:DB):return list(db.scalars(select(m.ResearchProject).order_by(m.ResearchProject.created_at.desc()).limit(200)))

@router.post('/projects',status_code=201)
def add_project(data:ProjectInput,db:DB):return commit(db,m.ResearchProject(**data.model_dump()))

@router.put('/projects/{ident}')
def edit_project(ident:UUID,data:ProjectInput,db:DB):
    item=get(db,m.ResearchProject,ident)
    for k,v in data.model_dump().items():setattr(item,k,v)
    return commit(db,item)

@router.delete('/{collection}/{ident}',status_code=204)
def delete_catalog(collection:Literal['species','specimens','projects','sources'],ident:UUID,db:DB):
    model={'species':m.Species,'specimens':m.Specimen,'projects':m.ResearchProject,'sources':m.DataSource}[collection]
    item=get(db,model,ident);db.delete(item);db.commit()

@router.post('/uploads',status_code=201)
async def upload(db:DB,file:UploadFile=File(...)):
    try:
        if file.content_type not in {'text/plain','application/octet-stream','text/x-fasta','application/x-fasta','application/fasta'}:
            raise HTTPException(415,'仅接受文本 FASTA 文件')
        if not file.filename or file.filename.rsplit('.',1)[-1].lower() not in {'fa','fasta','fna','txt'}:
            raise HTTPException(415,'文件扩展名应为 .fa/.fasta/.fna/.txt')
        raw=await file.read(200001)
        if len(raw)>200000:raise HTTPException(413,'FASTA 文件上限 200 KB')
        text=raw.decode('utf-8-sig')
        stored,sequences,_=store_fasta(db,text,file.filename)
        db.commit()
        return {'file':row(stored),'sequences':[row(s,('bases',)) for s in sequences]}
    except (UnicodeError,ValueError) as exc:
        db.rollback();raise HTTPException(422,str(exc)) from None
    finally:await file.close()

@router.get('/files/{ident}')
def sequence_file(ident:UUID,db:DB):return row(get(db,m.SequenceFile,ident))

@router.get('/files/{ident}/download')
def download_sequence_file(ident:UUID,db:DB):
    item=get(db,m.SequenceFile,ident)
    try:path=verified_file(item.relative_path,item.sha256)
    except ValueError as exc:raise HTTPException(409,str(exc))
    return FileResponse(path,filename=item.original_name,media_type=item.media_type)

@router.get('/sequences')
def sequences(db:DB,q:str='',gene:str|None=None,species_id:UUID|None=None,evidence_type:str|None=None,accession:str|None=None,limit:int=Query(100,ge=1,le=200),offset:int=Query(0,ge=0)):
    query=select(m.GeneSequence)
    if q:query=query.where(m.GeneSequence.label.ilike(f'%{q}%'))
    if gene:query=query.where(m.GeneSequence.gene_name==gene)
    if species_id:query=query.where(m.GeneSequence.species_id==species_id)
    if evidence_type:query=query.where(m.GeneSequence.evidence_type==evidence_type)
    if accession:query=query.where(m.GeneSequence.accession==accession)
    return [row(s,('bases',)) for s in db.scalars(query.order_by(m.GeneSequence.created_at.desc()).limit(limit).offset(offset))]

@router.get('/sequences/{ident}')
def sequence(ident:UUID,db:DB):return row(get(db,m.GeneSequence,ident))

@router.post('/sequences',status_code=201)
def sequence_metadata(data:SequenceMetadata,db:DB):
    get(db,m.SequenceFile,data.file_id)
    s=db.scalar(select(m.GeneSequence).where(m.GeneSequence.file_id==data.file_id,m.GeneSequence.label==data.label))
    if not s:raise HTTPException(404,'文件中没有此序列标题')
    if data.species_id:
        species=get(db,m.Species,data.species_id)
        if species.is_non_avian_dinosaur and data.evidence_type=='REAL_DATA':raise HTTPException(422,'禁止将非鸟类恐龙序列标为真实数据')
    if data.source_id:get(db,m.DataSource,data.source_id)
    if data.evidence_type=='REAL_DATA':
        # Do not let an arbitrary accession claim turn user input into verified data.
        if s.evidence_type!='REAL_DATA' or any(getattr(s,k)!=getattr(data,k) for k in ['species_id','gene_name','source_id','accession','accession_version']):
            raise HTTPException(422,'REAL_DATA 仅接受已核验导入的序列及其原始来源元数据；用户声明不能代替来源核验')
        return row(s)
    if s.evidence_type=='REAL_DATA' or db.scalar(select(m.JobSequence.job_id).where(m.JobSequence.sequence_id==s.id).limit(1)):
        raise HTTPException(409,'已核验或已被任务引用的序列元数据不可改写')
    for k,v in data.model_dump(exclude={'file_id','label'}).items():setattr(s,k,v)
    return commit(db,s)

@router.post('/jobs',status_code=201)
def add_job(data:JobInput,db:DB):
    file=get(db,m.SequenceFile,data.file_id)
    sequences=list(db.scalars(select(m.GeneSequence).where(m.GeneSequence.file_id==file.id)))
    if data.algorithm=='evolution' and not data.homologous_confirmed:raise HTTPException(422,'请确认同源性')
    p=data.simulation.model_dump() if data.algorithm=='reconstruction' else {'homologous_confirmed':data.homologous_confirmed}
    return row(create_job(db,file,sequences,data.algorithm,p,data.project_id),('result',))

@router.post('/jobs/{ident}/run')
def run_job(ident:UUID,db:DB):return execute_job(db,get(db,m.AnalysisJob,ident))

@router.get('/jobs')
def jobs(db:DB,project_id:UUID|None=None,status:str|None=None,algorithm:str|None=None,limit:int=Query(50,ge=1,le=200),offset:int=Query(0,ge=0),q:str=Query('',max_length=200)):
    query=select(m.AnalysisJob)
    if project_id:query=query.where(m.AnalysisJob.project_id==project_id)
    if status:query=query.where(m.AnalysisJob.status==status)
    if algorithm:query=query.where(m.AnalysisJob.algorithm==algorithm)
    if q.strip():
        needle=q.strip().replace('\\','\\\\').replace('%','\\%').replace('_','\\_')
        pattern=f'%{needle}%'
        query=query.where(or_(cast(m.AnalysisJob.id,String).ilike(pattern,escape='\\'),cast(m.AnalysisJob.created_at,String).ilike(pattern,escape='\\')))
    return [row(j,('result',)) for j in db.scalars(query.order_by(m.AnalysisJob.created_at.desc(),m.AnalysisJob.id.desc()).limit(limit).offset(offset))]

@router.get('/jobs/{ident}')
def job(ident:UUID,db:DB):
    item=get(db,m.AnalysisJob,ident)
    return {**row(item),'sequence_ids':list(db.scalars(select(m.JobSequence.sequence_id).where(m.JobSequence.job_id==ident).order_by(m.JobSequence.position))),
            'artifacts':[row(a) for a in db.scalars(select(m.ResearchArtifact).where(m.ResearchArtifact.job_id==ident))],
            'trees':[row(t) for t in db.scalars(select(m.PhylogeneticTree).where(m.PhylogeneticTree.job_id==ident))]}

@router.post('/jobs/{ident}/bundle',status_code=201)
def bundle(ident:UUID,db:DB):
    job=get(db,m.AnalysisJob,ident)
    if job.status!='completed':raise HTTPException(409,'仅能打包已完成任务')
    files=list(db.scalars(select(m.ResearchArtifact).where(m.ResearchArtifact.job_id==ident,m.ResearchArtifact.kind!='bundle').order_by(m.ResearchArtifact.created_at).limit(201)))
    original=get(db,m.SequenceFile,job.input_file_id)
    if len(files)>200 or sum(f.byte_size for f in files)+original.byte_size>64000000:
        raise HTTPException(413,'单次归档上限为 200 个成果、64 MB，请分别下载较大的文件')
    buffer=io.BytesIO()
    try:
        with zipfile.ZipFile(buffer,'w',compression=zipfile.ZIP_DEFLATED) as archive:
            archive.writestr('input.fasta',verified_file(original.relative_path,original.sha256).read_bytes())
            manifest={'job_id':str(job.id),'algorithm':job.algorithm,'parameters':job.parameters,
                'project_id':str(job.project_id) if job.project_id else None, 'research_context':job.parameters.get('research_context'),
                'software_versions':job.software_versions,'created_at':str(job.created_at),'finished_at':str(job.finished_at),
                'input_sha256':original.sha256,'classification':job.result['classification'],'sources':job.result.get('sources'), 'files':[]}
            for item in files:
                filename=re.sub(r'[^a-zA-Z0-9._-]+','-',item.filename).strip('.-')[:100] or 'result'
                key=f'artifacts/{item.id}/{filename}'
                archive.writestr(key,verified_file(item.relative_path,item.sha256).read_bytes())
                manifest['files'].append({'archive_path':key,'sha256':item.sha256,'kind':item.kind,'byte_size':item.byte_size})
            archive.writestr('manifest.json',json.dumps(manifest,ensure_ascii=False,indent=2))
        output=artifact(db,job,buffer.getvalue(),'bundle',f'genesis-experiment-{str(job.id)[:8]}.zip','application/zip')
        db.commit();return row(output)
    except ValueError as exc:
        db.rollback();raise HTTPException(409,str(exc)) from None

@router.get('/alignments/{ident}')
def alignment(ident:UUID,db:DB):return row(get(db,m.AlignmentResult,ident))

@router.get('/trees')
def trees(db:DB,job_id:UUID|None=None,limit:int=Query(50,ge=1,le=200)):
    query=select(m.PhylogeneticTree)
    if job_id:query=query.where(m.PhylogeneticTree.job_id==job_id)
    return [row(t,('newick',)) for t in db.scalars(query.order_by(m.PhylogeneticTree.created_at.desc()).limit(limit))]

@router.get('/trees/{ident}')
def tree(ident:UUID,db:DB):return row(get(db,m.PhylogeneticTree,ident))

@router.get('/reconstructions')
def reconstructions(db:DB):return list(db.scalars(select(m.ReconstructionExperiment).order_by(m.ReconstructionExperiment.created_at.desc()).limit(100)))

@router.post('/reconstructions',status_code=201)
def add_reconstruction(data:ReconstructionInput,db:DB):
    reference=get(db,m.GeneSequence,data.reference_sequence_id)
    file,_,_=store_fasta(db,f'>{reference.label}\n{reference.bases}\n','simulation-reference.fasta')
    if reference.sequence_length>5000:raise HTTPException(422,'模拟参考序列最长 5000 bp')
    job=create_job(db,file,[reference],'reconstruction',data.model_dump(exclude={'reference_sequence_id','project_id'}),data.project_id)
    return execute_job(db,job)

@router.get('/reconstructions/{ident}')
def reconstruction(ident:UUID,db:DB):return row(get(db,m.ReconstructionExperiment,ident))

@router.get('/artifacts')
def artifacts(db:DB,job_id:UUID|None=None,limit:int=Query(100,ge=1,le=200)):
    query=select(m.ResearchArtifact)
    if job_id:query=query.where(m.ResearchArtifact.job_id==job_id)
    return list(db.scalars(query.order_by(m.ResearchArtifact.created_at.desc()).limit(limit)))

@router.get('/artifacts/{ident}/download')
def download_artifact(ident:UUID,db:DB):
    item=get(db,m.ResearchArtifact,ident)
    try:path=verified_file(item.relative_path,item.sha256)
    except ValueError as exc:raise HTTPException(409,str(exc))
    return FileResponse(path,filename=item.filename,media_type=item.media_type)

@router.post('/jobs/{ident}/artifacts',status_code=201)
async def save_artifact(ident:UUID,db:DB,file:UploadFile=File(...)):
    job=get(db,m.AnalysisJob,ident)
    if job.status!='completed':raise HTTPException(409,'仅能向已完成任务附加研究成果')
    try:
        content=await file.read(5000001)
        if not content or len(content)>5000000:raise HTTPException(413,'成果文件需在 1 byte 至 5 MB 之间')
        suffix=(file.filename or '').rsplit('.',1)[-1].lower()
        if suffix=='png':
            if content[:8]!=b'\x89PNG\r\n\x1a\n' or len(content)<33 or content[12:16]!=b'IHDR':raise HTTPException(422,'PNG 文件内容无效')
            w,h=struct.unpack('>II',content[16:24])
            if not w or not h or w*h>16000000:raise HTTPException(422,'PNG 尺寸无效或超过 1600 万像素')
            media='image/png'
        elif suffix in {'json','csv','md'}:
            decoded=content.decode('utf-8-sig')
            if '\x00' in decoded:raise ValueError('文本不能含 NUL')
            if suffix=='json':json.loads(decoded)
            media={'json':'application/json','csv':'text/csv','md':'text/markdown'}[suffix]
        else:raise HTTPException(415,'研究成果接受 PNG/CSV/JSON/Markdown；不接受可执行文件和 SVG 上传')
        original=file.filename or f'research-result.{suffix}'
        if '/' in original or '\\' in original or any(ord(c)<32 for c in original):raise HTTPException(422,'成果文件名不能包含路径或控制字符')
        display_name=re.sub(r'[^a-zA-Z0-9._-]+','-',original).strip('.-')[:100] or f'research-result.{suffix}'
        result=artifact(db,job,content,'figure' if suffix=='png' else 'report',display_name,media)
        db.commit();return row(result)
    except (ValueError,UnicodeError):
        db.rollback();raise HTTPException(422,'成果文件内容校验失败') from None
    finally:await file.close()
