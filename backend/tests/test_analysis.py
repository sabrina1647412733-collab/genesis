from app.main import analyze, app
from fastapi.testclient import TestClient
import pytest

def test_gc():
    r=analyze('>a\nACGCNN')['records'][0]
    assert r['gc_percent']==75
    assert r['counts']['N']==2
@pytest.mark.parametrize('value',['ACGT','>a\nXYZ','>a','>a\nA\n>a\nC'])
def test_invalid(value):
    with pytest.raises(ValueError): analyze(value)
def test_api():
    c=TestClient(app)
    assert c.get('/api/health').status_code==200
    assert c.post('/api/analyze',json={'fasta':'>a\nXYZ'}).status_code==422
