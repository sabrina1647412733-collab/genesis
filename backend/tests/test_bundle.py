import io
import zipfile
import hashlib
import json
from uuid import uuid4
from fastapi.testclient import TestClient
from app.main import app

def test_reproducible_bundle_and_no_nested_archives():
    c=TestClient(app)
    file=c.post('/api/uploads',files={'file':('input.fasta',f'>user_{uuid4().hex}\nACGTACGT\n'.encode(),'text/plain')}).json()['file']
    job=c.post('/api/jobs',json={'file_id':file['id']}).json()
    assert c.post('/api/jobs/'+job['id']+'/bundle').status_code==409
    result=c.post('/api/jobs/'+job['id']+'/run').json()
    for _ in range(2):
        response=c.post('/api/jobs/'+job['id']+'/bundle')
        assert response.status_code==201,response.text
        item=response.json()
        data=c.get('/api/artifacts/'+item['id']+'/download').content
        assert hashlib.sha256(data).hexdigest()==item['sha256']
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            assert not any(name.endswith('.zip') for name in archive.namelist())
            manifest=json.loads(archive.read('manifest.json'))
            assert manifest['input_sha256']==hashlib.sha256(archive.read('input.fasta')).hexdigest()
            for entry in manifest['files']:
                assert hashlib.sha256(archive.read(entry['archive_path'])).hexdigest()==entry['sha256']
            assert manifest['job_id']==result['job_id']
