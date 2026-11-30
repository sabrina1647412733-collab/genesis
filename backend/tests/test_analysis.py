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


def test_mitochondrial_orf_qc():
    # Valid vertebrate mitochondrial ORF (TGA encodes Trp in Table 2, not a stop!)
    coding = 'ATG' + 'TGAGCC' * 10 + 'TAA'
    r = analyze(f'>cox1_ok\n{coding}')['records'][0]
    assert r['orf_qc']['status'] == 'pass'
    assert r['orf_qc']['best_frame'] == 1
    assert r['orf_qc']['internal_stops'] == 0

    # Sequence with internal stops in all 3 reading frames (period 4 hits TAA in frames +1, +2, +3)
    broken = 'TTAA' * 15
    r_bad = analyze(f'>numt_like\n{broken}')['records'][0]
    assert r_bad['orf_qc']['status'] == 'warning'
    assert r_bad['orf_qc']['internal_stops'] > 0

    # Short sequence (< 30 bp)
    r_short = analyze('>short\nACGTACGT')['records'][0]
    assert r_short['orf_qc']['status'] == 'short'
