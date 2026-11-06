from uuid import uuid4
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_job_search_filters_before_pagination_and_treats_wildcards_literally():
    response = client.post('/api/uploads', files={'file': ('test.fasta', f'>search_{uuid4().hex}\nACGTACGT\n'.encode(), 'text/plain')})
    assert response.status_code == 201
    job = client.post('/api/jobs', json={'file_id': response.json()['file']['id']}).json()
    rows = client.get('/api/jobs', params={'q': job['id'], 'status': 'pending', 'limit': 1}).json()
    assert [r['id'] for r in rows] == [job['id']]
    assert not client.get('/api/jobs', params={'q': job['id'], 'status': 'completed'}).json()
    assert not client.get('/api/jobs', params={'q': '%'}).json()
    assert not client.get('/api/jobs', params={'q': '_'}).json()
    assert client.get('/api/jobs', params={'q': job['id'], 'offset': 1}).json() == []
