"""The dinosaur catalogue must import idempotently and stay browsable."""
import json
from pathlib import Path
from collections import Counter
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from app.main import app
from app.db import SessionLocal, ROOT
from app import models as m
from app.seed import seed_catalogue

client = TestClient(app)
CATALOG = ROOT / 'data/catalog/dinosaurs.json'


def _entries():
    return json.loads(CATALOG.read_text(encoding='utf-8'))['entries']


def test_catalogue_file_matches_contract():
    entries = _entries()
    assert len(entries) == 100
    assert len({e['scientific_name'] for e in entries}) == 100
    assert {e['rank'] for e in entries} <= {'genus', 'species'}
    assert sum(1 for e in entries if e['rank'] == 'species') >= 25
    assert {e['clade'] for e in entries} == {'兽脚类', '蜥脚形类', '鸟脚类', '角龙类', '剑龙类', '甲龙类', '肿头龙类'}
    for entry in entries:
        for field in ('scientific_name', 'common_name', 'taxonomy', 'period', 'region', 'description',
                      'evidence_note', 'source_name', 'source_url', 'image_status', 'uncertainty'):
            assert entry.get(field) not in (None, ''), f"{entry['scientific_name']} missing {field}"
        assert entry['source_url'].startswith('https://')
        assert len(entry['description']) >= 30


def test_catalogue_import_is_idempotent():
    with SessionLocal() as db:
        before = db.scalar(select(func.count()).select_from(m.Species).where(m.Species.is_non_avian_dinosaur.is_(True)))
        assert before == 100
        assert seed_catalogue(db) == 100
        db.commit()
        after = db.scalar(select(func.count()).select_from(m.Species).where(m.Species.is_non_avian_dinosaur.is_(True)))
        assert after == before == 100


def test_database_matches_the_catalogue():
    expected = Counter(e['clade'] for e in _entries())
    rows = client.get('/api/species', params={'non_avian': 'true', 'limit': 200}).json()
    assert len(rows) == 100
    assert Counter(row['clade'] for row in rows) == expected
    ranks = Counter(row['taxon_rank'] for row in rows)
    assert ranks == Counter(e['rank'] for e in _entries())
    available = {row['scientific_name'] for row in rows if row['image_status'] == 'available'}
    assert 'Tyrannosaurus rex' in available and len(available) == 6
    for row in rows:
        assert row['description'], row['scientific_name']
        assert row['uncertainty'], row['scientific_name']
        assert row['source'] and row['source']['url'].startswith('https://')


def test_facets_and_filters():
    facets = client.get('/api/species/facets', params={'non_avian': 'true'}).json()
    assert facets['total'] == 100
    assert sum(item['count'] for item in facets['clades']) == 100
    assert {item['name'] for item in facets['clades']} == {'兽脚类', '蜥脚形类', '鸟脚类', '角龙类', '剑龙类', '甲龙类', '肿头龙类'}
    theropods = client.get('/api/species', params={'non_avian': 'true', 'clade': '兽脚类', 'limit': 200}).json()
    assert len(theropods) == 30 and all(row['clade'] == '兽脚类' for row in theropods)
    genera = client.get('/api/species', params={'non_avian': 'true', 'rank': 'genus', 'limit': 200}).json()
    assert len(genera) == 53 and all(row['taxon_rank'] == 'genus' for row in genera)
    by_name = client.get('/api/species', params={'non_avian': 'true', 'q': '霸王龙'}).json()
    assert by_name and any('霸王龙' in row['common_name'] for row in by_name)
    by_region = client.get('/api/species', params={'non_avian': 'true', 'region': '北美洲', 'limit': 200}).json()
    assert by_region and all('北美洲' in row['region'] for row in by_region)
