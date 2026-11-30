from contextlib import asynccontextmanager
from datetime import datetime,timezone
import os
from pathlib import Path
from uuid import UUID
from fastapi import FastAPI,HTTPException,Depends
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel,Field
from sqlalchemy import select,text,update
from sqlalchemy.exc import IntegrityError,SQLAlchemyError
from sqlalchemy.orm import Session
from .analysis import analyze
from .db import get_db,SessionLocal,engine
from . import models as m
from .api import router
from .auth import AuthMiddleware,router as auth_router
from .research import router as research_router
from .stats import router as stats_router
from .repository import store_fasta,create_job,execute_job,source_manifest
from .storage import verified_file

@asynccontextmanager
async def lifespan(app):
    # One API worker: computations interrupted by process restart are visible, not silently lost.
    if engine is not None:
        try:
            with engine.connect() as lock:
                if lock.execute(text('SELECT pg_try_advisory_lock(743675001)')).scalar():
                    try:
                        with SessionLocal() as db:
                            db.execute(update(m.AnalysisJob).where(m.AnalysisJob.status=='running').values(status='interrupted',finished_at=datetime.now(timezone.utc),error='服务中断；原始输入与任务参数已保留，请创建新任务重新运行'))
                            db.execute(update(m.SimulationComparison).where(m.SimulationComparison.status=='running').values(status='interrupted',finished_at=datetime.now(timezone.utc),error='服务中断；已完成子任务保留，请新建对比实验'))
                            db.commit()
                    finally:
                        lock.execute(text('SELECT pg_advisory_unlock(743675001)'));lock.commit()
        except SQLAlchemyError:
            pass  # Health and CRUD return explicit 503 until PostgreSQL/migrations are available.
    yield

app=FastAPI(title='GENESIS',version='0.3.0',lifespan=lifespan)
app.include_router(auth_router)
app.include_router(router)
app.include_router(research_router)
app.include_router(stats_router)
app.add_middleware(AuthMiddleware)

@app.exception_handler(IntegrityError)
async def integrity_error(request,exc):
    return JSONResponse(status_code=409,content={'detail':'数据库唯一键、外键或科研真实性约束冲突；已有科研记录不会被覆盖'})

@app.exception_handler(SQLAlchemyError)
async def database_error(request,exc):
    return JSONResponse(status_code=503,content={'detail':'PostgreSQL 不可用或迁移未完成，请检查数据库健康状态'})

class Input(BaseModel):
    fasta:str=Field(min_length=1,max_length=200000)
    homologous_confirmed:bool=False
    project_id:UUID|None=None
    distance_model:str='p-distance'
    outgroup:str|None=None

@app.get('/api/health')
def health(db:Session=Depends(get_db)):
    db.execute(text('SELECT 1'))
    revision=db.execute(text('SELECT version_num FROM alembic_version')).scalar_one()
    return {'status':'ok','version':'0.3.0','database':'postgresql','migration':revision}

@app.get('/api/dataset')
def dataset(db:Session=Depends(get_db)):
    sequences=list(db.scalars(select(m.GeneSequence).where(m.GeneSequence.evidence_type=='REAL_DATA',
        m.GeneSequence.provenance['dataset'].astext=='birds_cox1')))
    if not sequences:raise HTTPException(503,'数据库尚未导入 COX1 样本，请执行 app.seed')
    sequences.sort(key=lambda s:s.provenance['dataset_order'])
    file=db.get(m.SequenceFile,sequences[0].file_id)
    try:fasta=verified_file(file.relative_path,file.sha256).read_text(encoding='utf-8')
    except ValueError as exc:raise HTTPException(409,str(exc))
    return {'fasta':fasta,'manifest':source_manifest(db,sequences,file.sha256),'file_id':file.id,
            'sequence_ids':[s.id for s in sequences]}

def submit(data,db,algorithm):
    try:
        file,sequences,_=store_fasta(db,data.fasta)
        params={'homologous_confirmed':data.homologous_confirmed}
        if algorithm=='evolution':
            params['distance_model']=data.distance_model
            if data.outgroup:
                params['outgroup']=data.outgroup
        job=create_job(db,file,sequences,algorithm,params,data.project_id)
    except ValueError as exc:
        db.rollback();raise HTTPException(422,str(exc)) from None
    return execute_job(db,job)

@app.post('/api/analyze')
def run(data:Input,db:Session=Depends(get_db)):
    return submit(data,db,'statistics')

@app.post('/api/evolution')
def evolve(data:Input,db:Session=Depends(get_db)):
    if not data.homologous_confirmed:raise HTTPException(422,'请确认同一基因、相同方向和可比区段；算法不能自动证明同源性')
    return submit(data,db,'evolution')

# Single-process deployment: when GENESIS_FRONTEND_DIST points at a built SPA, serve it here
# so one port exposes /api and the site. Unset in development, where Vite serves the frontend.
frontend_dist=os.environ.get('GENESIS_FRONTEND_DIST','')
if frontend_dist and Path(frontend_dist).is_dir():
    app.mount('/',StaticFiles(directory=frontend_dist,html=True),name='spa')
