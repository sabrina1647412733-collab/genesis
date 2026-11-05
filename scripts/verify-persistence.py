"""Acceptance test using two real API processes and a PostgreSQL restart."""
from pathlib import Path
import os
import subprocess
import sys
import time
import hashlib
from uuid import uuid4
from dotenv import dotenv_values
from sqlalchemy.engine import make_url
import httpx

ROOT=Path(__file__).resolve().parents[1]
config=dotenv_values(ROOT/'.env')
url=make_url(config['DATABASE_URL']).set(database='genesis_test')
if url.host not in {'127.0.0.1','localhost'} or url.port!=15432:raise RuntimeError('Only the project-owned local test cluster may be restarted')
env=os.environ.copy()
env.update(DATABASE_URL=url.render_as_string(hide_password=False),GENESIS_STORAGE=str(ROOT/'.runtime/test-storage'),
    MAFFT_HOME=config['MAFFT_HOME'],TEMP=str(ROOT/'.runtime/tmp'),TMP=str(ROOT/'.runtime/tmp'))
client=httpx.Client(base_url='http://127.0.0.1:18001',timeout=150)
log=(ROOT/'.runtime/restart-api.log').open('ab')
process=None
def start():
    global process
    process=subprocess.Popen([sys.executable,'-m','uvicorn','app.main:app','--app-dir','backend','--host','127.0.0.1','--port','18001'],
        cwd=ROOT,env=env,stdout=log,stderr=log,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
    for _ in range(100):
        try:
            if client.get('/api/health').status_code==200:return
        except httpx.HTTPError:pass
        if process.poll() is not None:raise RuntimeError('API startup failed; see project runtime log')
        time.sleep(.1)
    raise RuntimeError('API health timeout')
def stop():
    if process and process.poll() is None:process.terminate();process.wait(timeout=15)
def request(method,path,**kwargs):
    response=client.request(method,path,**kwargs)
    if response.status_code>=400:raise RuntimeError(f'{method} {path}: {response.status_code} {response.text[:400]}')
    return response.json()
try:
    start()
    source=request('GET','/api/sources')[0]
    species=request('POST','/api/species',json={'scientific_name':'Acceptance test '+uuid4().hex,'dna_evidence':'USER_PROVIDED','source_id':source['id']})
    assert request('GET','/api/species/'+species['id'])['id']==species['id']
    sample=request('GET','/api/dataset')
    uploaded=request('POST','/api/uploads',files={'file':('birds.fasta',sample['fasta'].encode(),'text/plain')})
    job=request('POST','/api/jobs',json={'file_id':uploaded['file']['id'],'algorithm':'evolution','homologous_confirmed':True})
    result=request('POST',f"/api/jobs/{job['id']}/run")
    tree=request('GET','/api/trees/'+result['tree_id'])
    saved=request('GET','/api/jobs/'+job['id'])
    assert len(saved['sequence_ids'])==5 and saved['status']=='completed'
    artifact=saved['artifacts'][0]
    file_hash=hashlib.sha256(client.get('/api/artifacts/'+artifact['id']+'/download').content).hexdigest()
    assert file_hash==artifact['sha256']
    stop();start()
    assert request('GET','/api/jobs/'+job['id'])['result']==result
    assert request('GET','/api/trees/'+tree['id'])['newick']==tree['newick']
    stop()
    pg=Path('E:/AI-Platform/toolchain/genesis-postgresql/pgsql/bin/pg_ctl.exe')
    state=ROOT/'.runtime/postgres'
    subprocess.run([str(pg),'-D',str(state),'-m','fast','-w','restart','-l',str(ROOT/'.runtime/postgres.log')],
        check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
        creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
    start()
    assert request('GET','/api/species/'+species['id'])['id']==species['id']
    assert request('GET','/api/jobs/'+job['id'])['result']==result
    assert request('GET','/api/trees/'+tree['id'])['newick']==tree['newick']
    assert hashlib.sha256(client.get('/api/artifacts/'+artifact['id']+'/download').content).hexdigest()==file_hash
    print('PASS: real API restart AND PostgreSQL restart preserved species, five verified sequences, uploaded FASTA, job, alignment, Newick and artifacts.')
    print('Persistent job:',job['id'],'tree:',tree['id'])
finally:
    stop();log.close();client.close()
