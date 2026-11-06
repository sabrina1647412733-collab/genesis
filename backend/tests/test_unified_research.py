import statistics
from uuid import uuid4
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from app.main import app
from app.db import SessionLocal
from app import models as m

client = TestClient(app)

def subject_project():
    dinosaur = client.get('/api/species', params={'q': 'Tyrannosaurus rex', 'non_avian': True}).json()[0]
    response = client.post('/api/projects/start', json={'species_id': dinosaur['id']})
    assert response.status_code == 201, response.text
    return response.json()

def comparison_body(project=None):
    reference = client.get('/api/sequences', params={'evidence_type': 'REAL_DATA', 'limit': 1}).json()[0]
    return {'reference_sequence_id': reference['id'], 'project_id': project, 'base_seed': 100,
        'repeats': 2, 'conditions': [{'coverage': 2, 'damage_rate': 0}, {'coverage': 2, 'damage_rate': .5}]}

def test_project_subject_manual_and_legacy():
    project = subject_project()
    assert project['subject_snapshot']['scientific_name'] == 'Tyrannosaurus rex'
    assert project['subject_snapshot']['dna_evidence'] == 'NO_VERIFIED_DNA'
    reopened = client.get('/api/projects/' + project['id'])
    assert reopened.status_code == 200 and reopened.json()['subject_snapshot'] == project['subject_snapshot']
    name = 'Unverified ' + uuid4().hex
    body = {'manual_subject': {'common_name': '用户新恐龙', 'scientific_name': name,
        'evolutionary_period': '用户填写时期', 'taxonomy': '用户填写分类', 'notes': '未核验备注'}}
    manual = client.post('/api/projects/start', json=body)
    assert manual.status_code == 201, manual.text
    assert manual.json()['subject_snapshot']['verification'] == 'USER_UNVERIFIED'
    species = client.get('/api/species/' + manual.json()['species_id']).json()
    assert species['source']['kind'] == 'USER_UNVERIFIED' and species['dna_evidence'] == 'NO_VERIFIED_DNA'
    assert client.post('/api/projects/start', json=body).status_code == 409
    assert client.post('/api/projects/start', json={}).status_code == 422
    assert client.post('/api/projects/start', json={'species_id': project['species_id'], **body}).status_code == 422
    legacy = client.post('/api/projects', json={'title': 'Legacy project'}).json()
    assert client.get('/api/projects/' + legacy['id']).json()['subject_snapshot'] == {}

def test_full_research_real_algorithms_and_grouped_results():
    project = subject_project()
    dataset = client.get('/api/dataset').json()
    for endpoint in ('analyze', 'evolution'):
        response = client.post('/api/' + endpoint, json={'fasta': dataset['fasta'],
            'homologous_confirmed': True, 'project_id': project['id']})
        assert response.status_code == 200, response.text
        assert response.json()['project_id'] == project['id']
        assert response.json()['sources']['records'][0]['organism'] != 'Tyrannosaurus rex'
        assert response.json()['research_context']['subject']['scientific_name'] == 'Tyrannosaurus rex'
        if endpoint == 'evolution':
            assert response.json()['evolution']['valid_sites'] > 1000
    created = client.post('/api/comparisons', json=comparison_body(project['id']))
    assert created.status_code == 201, created.text
    comparison = created.json()
    assert len(comparison['runs']) == 4
    child = comparison['runs'][0]
    assert client.post('/api/jobs/' + child['id'] + '/run').status_code == 409
    response = client.post('/api/comparisons/' + comparison['id'] + '/run')
    assert response.status_code == 200, response.text
    result = response.json()
    assert result['status'] == 'completed'
    assert len(result['artifacts']) == 3
    assert all(client.get('/api/artifacts/'+a['id']+'/download').status_code == 200 for a in result['artifacts'])
    assert {r['parameters']['seed'] for r in result['runs']} == {100, 101, 102, 103}
    for group in result['summary']['groups']:
        values = []
        for run in group['runs']:
            job = client.get('/api/jobs/' + run['job_id']).json()
            assert job['status'] == 'completed' and job['project_id'] == project['id']
            assert job['result']['simulation']['seed'] == run['seed']
            assert job['result']['simulation']['fragments']
            values.append(job['result']['simulation']['metrics']['correct_fraction_all_sites'])
        metric = group['metrics']['correct_fraction_all_sites']
        assert metric['mean'] == statistics.mean(values)
        assert metric['sample_sd'] == statistics.stdev(values)
    assert '教学模拟' in ''.join(result['summary']['explanations'])
    assert client.post('/api/comparisons/' + comparison['id'] + '/run').status_code == 409
    record = client.get('/api/projects/' + project['id'] + '/record').json()
    assert len(record['jobs']) == 6 and len(record['comparisons']) == 1
    assert record['input_sequences']
    assert any(a['filename'] == 'comparison-summary.csv' for a in record['artifacts'])
    assert client.get('/api/comparisons', params={'project_id': project['id']}).json()[0]['id'] == comparison['id']

def test_comparison_limits_and_null_metrics():
    body = comparison_body()
    assert client.post('/api/comparisons', json={**body, 'conditions': body['conditions'] * 3, 'repeats': 5}).status_code == 422
    assert client.post('/api/comparisons', json={**body, 'base_seed': 2147483647}).status_code == 422
    expensive = {**body, 'conditions': [{'coverage': 100}] * 6, 'repeats': 3}
    assert client.post('/api/comparisons', json=expensive).status_code == 422
    uploaded = client.post('/api/uploads', files={'file': ('unknown.fasta', b'>UNKNOWN_' + uuid4().hex.encode() + b'\n' + b'N' * 100, 'text/plain')}).json()
    body.update(reference_sequence_id=uploaded['sequences'][0]['id'], repeats=1,
        conditions=[{'coverage': 1, 'error_rate': 0}, {'coverage': 1, 'error_rate': 0}])
    created = client.post('/api/comparisons', json=body).json()
    run = client.post('/api/comparisons/' + created['id'] + '/run')
    assert run.status_code == 200, run.text
    metric = run.json()['summary']['groups'][0]['metrics']['accuracy_on_called_sites']
    assert metric == {'n': 0, 'mean': None, 'sample_sd': None, 'min': None, 'max': None}
    assert '无可评估位点' in run.json()['summary']['explanations'][0]

def test_comparison_lock_and_partial_failure(monkeypatch):
    body = comparison_body()
    created = client.post('/api/comparisons', json=body).json()
    with SessionLocal() as db:
        db.execute(text('SELECT pg_advisory_lock(743675001)'))
        try:
            assert client.post('/api/comparisons/' + created['id'] + '/run').status_code == 429
        finally:
            db.execute(text('SELECT pg_advisory_unlock(743675001)')); db.commit()
    assert client.get('/api/comparisons/' + created['id']).json()['status'] == 'pending'
    from app import repository
    original = repository.reconstruct
    calls = 0
    def fail_second(*args, **kwargs):
        nonlocal calls
        calls += 1
        if calls == 2: raise RuntimeError('deliberate isolated-test failure')
        return original(*args, **kwargs)
    monkeypatch.setattr(repository, 'reconstruct', fail_second)
    assert client.post('/api/comparisons/' + created['id'] + '/run').status_code == 503
    saved = client.get('/api/comparisons/' + created['id']).json()
    assert saved['status'] == 'failed' and saved['summary'] is None
    assert [j['status'] for j in saved['runs']] == ['completed', 'failed', 'pending', 'pending']

def test_startup_recovers_interrupted_comparison():
    from app.repository import now
    created = client.post('/api/comparisons', json=comparison_body()).json()
    with SessionLocal() as db:
        comparison = db.get(m.SimulationComparison, created['id'])
        comparison.status = 'running'; comparison.started_at = now()
        job = db.get(m.AnalysisJob, created['runs'][0]['id'])
        job.status = 'running'; job.started_at = now()
        db.commit()
    with TestClient(app) as restarted:
        saved = restarted.get('/api/comparisons/' + created['id']).json()
        assert saved['status'] == 'interrupted' and saved['summary'] is None
        assert saved['runs'][0]['status'] == 'interrupted'
