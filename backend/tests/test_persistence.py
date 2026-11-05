import hashlib
from uuid import uuid4
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import inspect,select
from sqlalchemy.exc import IntegrityError
from app.main import app
from app.db import engine,SessionLocal
from app import models as m
from app.storage import resolve_key

client=TestClient(app)

def test_actual_schema_and_health():
    tables=set(inspect(engine).get_table_names())
    assert {'species','specimens','gene_sequences','sequence_files','analysis_jobs','alignment_results',
            'phylogenetic_trees','reconstruction_experiments','research_projects','research_artifacts','data_sources','job_sequences'}<=tables
    assert client.get('/api/health').json()['database']=='postgresql'

def test_species_crud_and_constraints():
    source=client.get('/api/sources').json()[0]
    name='Test species '+uuid4().hex
    body={'scientific_name':name,'dna_evidence':'USER_PROVIDED','source_id':source['id']}
    response=client.post('/api/species',json=body)
    assert response.status_code==201,response.text
    ident=response.json()['id']
    assert client.get('/api/species',params={'q':name}).json()[0]['id']==ident
    body['common_name']='测试数据库专用'
    assert client.put('/api/species/'+ident,json=body).json()['common_name']=='测试数据库专用'
    assert client.post('/api/species',json=body).status_code==409
    bad={**body,'scientific_name':'Invalid dinosaur '+uuid4().hex,'is_non_avian_dinosaur':True}
    assert client.post('/api/species',json=bad).status_code==422
    assert client.delete('/api/species/'+ident).status_code==204

def test_verified_sequence_metadata():
    seq=client.get('/api/sequences',params={'evidence_type':'REAL_DATA','gene':'COX1'}).json()[0]
    fields=['file_id','label','species_id','gene_name','source_id','accession','accession_version','retrieved_at','evidence_type']
    response=client.post('/api/sequences',json={k:seq[k] for k in fields})
    assert response.status_code==201,response.text
    assert response.json()['accession_version']>0
    assert response.json()['retrieved_at']
    assert client.get('/api/sequences',params={'accession':seq['accession']}).json()

def upload(text=None):
    text=text or '>USER_TEST_'+uuid4().hex+'\n'+ 'ACGT'*30+'\n'
    response=client.post('/api/uploads',files={'file':('research.fasta',text.encode(),'text/plain')})
    assert response.status_code==201,response.text
    return response.json()

def test_upload_job_artifacts_and_reopen():
    uploaded=upload();file=uploaded['file']
    raw=client.get('/api/files/'+file['id']+'/download').content
    assert hashlib.sha256(raw).hexdigest()==file['sha256']
    project=client.post('/api/projects',json={'title':'Integration '+uuid4().hex,'description':'test database only'}).json()
    job=client.post('/api/jobs',json={'file_id':file['id'],'project_id':project['id']}).json()
    assert job['status']=='pending'
    result=client.post('/api/jobs/'+job['id']+'/run')
    assert result.status_code==200,result.text
    assert result.json()['records'][0]['gc_percent']==50
    reopened=client.get('/api/jobs/'+job['id']).json()
    assert reopened['status']=='completed'
    assert reopened['result']==result.json()
    assert reopened['sequence_ids']==[uploaded['sequences'][0]['id']]
    assert reopened['artifacts']
    artifact=reopened['artifacts'][0]
    downloaded=client.get('/api/artifacts/'+artifact['id']+'/download')
    assert hashlib.sha256(downloaded.content).hexdigest()==artifact['sha256']
    assert client.post('/api/jobs/'+job['id']+'/run').status_code==409
    assert client.delete('/api/projects/'+project['id']).status_code==409
    assert client.get('/api/jobs',params={'project_id':project['id']}).json()[0]['id']==job['id']
    attached=client.post('/api/jobs/'+job['id']+'/artifacts',files={'file':('methods.md',b'# Test method\n','text/markdown')})
    assert attached.status_code==201,attached.text

def test_tree_and_alignment_persist():
    sample=client.get('/api/dataset').json()
    job=client.post('/api/jobs',json={'file_id':sample['file_id'],'algorithm':'evolution','homologous_confirmed':True}).json()
    result=client.post('/api/jobs/'+job['id']+'/run')
    assert result.status_code==200,result.text
    tree=client.get('/api/trees/'+result.json()['tree_id']).json()
    assert tree['newick']==result.json()['evolution']['newick']
    assert tree['job_id']==job['id'] and tree['rooted'] is False
    assert tree['parameters']['distance']=='p-distance'
    alignment=client.get('/api/alignments/'+tree['alignment_id']).json()
    assert alignment['method']=='MAFFT' and alignment['statistics']['valid_sites']>1000
    assert len(client.get('/api/jobs/'+job['id']).json()['sequence_ids'])==5

def test_simulation_reproducibility_and_history():
    reference=client.get('/api/sequences',params={'evidence_type':'REAL_DATA'}).json()[0]
    body={'reference_sequence_id':reference['id'],'seed':94,'coverage':5,'fragment_length':60,'error_rate':.01,'damage_rate':.1}
    a=client.post('/api/reconstructions',json=body);b=client.post('/api/reconstructions',json=body)
    assert a.status_code==201,a.text
    assert b.status_code==201,b.text
    assert a.json()['simulation']['consensus']==b.json()['simulation']['consensus']
    experiment=client.get('/api/reconstructions/'+a.json()['reconstruction_id']).json()
    assert experiment['evidence_type']=='SIMULATION'
    assert experiment['reference_sequence_id']==reference['id']
    assert client.get('/api/reconstructions').json()
    assert len(client.get('/api/dataset').json()['manifest']['records'])==5

def test_upload_security_and_provenance():
    for filename,content,mime,status in [('../../outside.fasta',b'>a\nACGT','text/plain',422),
       ('x.fasta',b'not fasta','text/plain',422),('x.fasta',b'x'*200001,'text/plain',413),
       ('x.png',b'>a\nACGT','image/png',415),('x.fasta',b'\xff\xfe','text/plain',422)]:
        assert client.post('/api/uploads',files={'file':(filename,content,mime)}).status_code==status
    for key in ['../../file','/etc/passwd','C:/Windows/file','sequences/../../x','a\\b']:
        with pytest.raises(ValueError):resolve_key(key)
    assert client.get('/api/artifacts/not-a-uuid/download').status_code==422
    seq=upload()['sequences'][0]
    assert client.post('/api/sequences',json={'file_id':seq['file_id'],'label':seq['label'],'evidence_type':'REAL_DATA'}).status_code==422

def test_database_guards_and_rollback():
    with SessionLocal() as db:
        real=db.scalar(select(m.GeneSequence).where(m.GeneSequence.evidence_type=='REAL_DATA'))
        dinosaur=db.scalar(select(m.Species).where(m.Species.is_non_avian_dinosaur))
        real.species_id=dinosaur.id
        with pytest.raises(IntegrityError):db.commit()
        db.rollback()
        assert db.get(m.GeneSequence,real.id).species_id!=dinosaur.id

def test_file_integrity_error():
    file=upload()['file'];path=resolve_key(file['relative_path']);original=path.read_bytes()
    try:
        path.write_bytes(b'tampered')
        assert client.get('/api/files/'+file['id']+'/download').status_code==409
    finally:path.write_bytes(original)

def test_artifact_display_name_and_path_rejection():
    uploaded=upload()
    job=client.post('/api/jobs',json={'file_id':uploaded['file']['id']}).json()
    assert client.post('/api/jobs/'+job['id']+'/run').status_code==200
    saved=client.post('/api/jobs/'+job['id']+'/artifacts',files={'file':('genesis-methods.md',b'# Real run report','text/markdown')})
    assert saved.status_code==201
    assert saved.json()['filename']=='genesis-methods.md'
    assert client.post('/api/jobs/'+job['id']+'/artifacts',files={'file':('../../outside.md',b'# Report','text/markdown')}).status_code==422
