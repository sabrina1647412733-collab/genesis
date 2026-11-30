import io
import os
import pytest
from Bio import Phylo
from fastapi.testclient import TestClient
from app.evolution import infer, evolution
from app.main import app, analyze


def test_distance_and_complete_deletion():
    r = infer(['ACGTN-', 'ACGAN-', 'ACGGN-'], ['a', 'b', 'c'])
    assert r['valid_sites'] == 4
    assert r['excluded_sites'] == 2
    assert r['matrix'][0][1] == 0.25
    assert r['conserved_sites'] == 3
    tree = Phylo.read(io.StringIO(r['newick']), 'newick')
    assert {c.name for c in tree.get_terminals()} == {'a', 'b', 'c'}


def test_empty_valid_sites():
    with pytest.raises(ValueError):
        infer(['NN', 'NN', 'NN'], ['a', 'b', 'c'])


def test_identical_sequences_fall_back_to_topology():
    r = infer(['ACGT', 'ACGT', 'ACGT'], ['a', 'b', 'c'])
    assert r['topology_fallback'] is True
    assert r['matrix'][0][1] == 0.0
    tree = Phylo.read(io.StringIO(r['newick']), 'newick')
    assert {c.name for c in tree.get_terminals()} == {'a', 'b', 'c'}
    assert all((c.branch_length or 0) == 0 for c in tree.find_clades())
    assert r['bootstrap']['replicates'] == 0  # 序列完全相同时不做支持度估计


def test_api_confirmation_and_tool_missing(monkeypatch):
    c = TestClient(app)
    assert c.post('/api/evolution', json={'fasta': '>a\nACGT'}).status_code == 422
    monkeypatch.delenv('MAFFT_HOME', raising=False)
    monkeypatch.setattr('app.evolution.shutil.which', lambda _: None)
    text = ''.join(f'>{n}\n'+ 'ACGT'*20+'\n' for n in ['a','b','c'])
    assert c.post('/api/evolution', json={'fasta': text, 'homologous_confirmed': True}).status_code == 503


@pytest.mark.skipif(not os.environ.get('MAFFT_HOME') and os.name == 'nt', reason='MAFFT_HOME not set')
def test_real_mafft_and_cached_birds():
    c = TestClient(app)
    sample = c.get('/api/dataset')
    assert sample.status_code == 200
    response = c.post('/api/evolution', json={'fasta': sample.json()['fasta'], 'homologous_confirmed': True})
    assert response.status_code == 200, response.text
    result = response.json()
    assert result['classification'] == 'REAL DATA / MODEL INFERENCE'
    assert len(result['records']) == 5
    assert result['evolution']['valid_sites'] > 1000
    for seq, original in zip(result['evolution']['aligned_sequences'], result['records']):
        assert seq.replace('-', '') == original['sequence']


def test_alignment_timeout(monkeypatch):
    import subprocess
    monkeypatch.setattr('app.evolution.mafft_command', lambda: ['mafft'])
    def timeout(*args, **kwargs):
        raise subprocess.TimeoutExpired('mafft', 120)
    monkeypatch.setattr('app.evolution.subprocess.run', timeout)
    text = ''.join(f'>{n}\n'+ 'ACGT'*20+'\n' for n in ['a','b','c'])
    with pytest.raises(RuntimeError, match='120'):
        evolution(analyze(text)['records'])


def test_k2p_and_jc69_models_and_saturation():
    import math
    # 10 sites: seq a vs b differs at 1 transition (A->G) and 1 transversion (C->A)
    # p = 0.2, P = 0.1, Q = 0.1
    a = 'ACGTACGTAC'
    b = 'GAGTACGTAC'  # pos 0: A->G (ts), pos 1: C->A (tv)
    c = 'ACGTACGTAT'  # pos 9: C->T (ts)
    r_jc = infer([a, b, c], ['a', 'b', 'c'], distance_model='jc69')
    expected_jc = -0.75 * math.log(1 - 4 / 3 * 0.2)
    assert abs(r_jc['matrix'][0][1] - expected_jc) < 1e-9
    assert r_jc['distance_model'] == 'jc69'

    r_k2p = infer([a, b, c], ['a', 'b', 'c'], distance_model='k2p')
    expected_k2p = -0.5 * math.log(1 - 2 * 0.1 - 0.1) - 0.25 * math.log(1 - 2 * 0.1)
    assert abs(r_k2p['matrix'][0][1] - expected_k2p) < 1e-9
    assert r_k2p['distance_model'] == 'k2p'
    assert r_k2p['ts_tv_ratio'] is not None and r_k2p['ts_tv_ratio'] > 0

    # Saturated sequences (100% difference) must raise explicit ValueError rather than fabricate numbers
    with pytest.raises(ValueError, match='饱和'):
        infer(['AAAA', 'CCCC', 'GGGG'], ['a', 'b', 'c'], distance_model='jc69')
    with pytest.raises(ValueError, match='饱和'):
        infer(['AAAA', 'CCCC', 'GGGG'], ['a', 'b', 'c'], distance_model='k2p')


def test_outgroup_rooting_and_validation():
    base = 'ACGTACGTACGTACGT' * 5  # 80 bp
    s1 = base
    s2 = 'GCGTACGTACGTACGT' * 5  # 1/16 diff
    s3 = 'AGGTACGTACGTACGT' * 5  # 2/16 diff
    s4 = 'ATGATCGTACGTACGT' * 5  # 4/16 = 25% diff (distant but unsaturated outgroup)
    r = infer([s1, s2, s3, s4], ['sp1', 'sp2', 'sp3', 'out'], distance_model='k2p', outgroup='out')
    assert r['rooted'] is True
    assert r['outgroup'] == 'out'
    tree = Phylo.read(io.StringIO(r['newick']), 'newick')
    assert {c.name for c in tree.get_terminals()} == {'sp1', 'sp2', 'sp3', 'out'}
    with pytest.raises(ValueError, match='外群'):
        infer([s1, s2, s3, s4], ['sp1', 'sp2', 'sp3', 'out'], outgroup='not_exist')
