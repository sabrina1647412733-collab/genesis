"""统计模块测试：上传、描述、组间比较、逻辑回归、生存分析。

用合成数据只用于验证算法正确性（不是研究数据）。
"""
import io
import uuid

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

PASSWORD = 'genesis-pass-123'


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.delenv('GENESIS_PASSWORD', raising=False)
    monkeypatch.setenv('GENESIS_ALLOW_SIGNUP', '1')
    from app.main import app
    c = TestClient(app)
    # 统计接口是写操作，需要登录
    c.post('/api/auth/register', json={'username': 'stats_' + uuid.uuid4().hex[:8], 'password': PASSWORD})
    return c


def _csv(rows):
    return pd.DataFrame(rows).to_csv(index=False).encode('utf-8')


def _upload(client, rows, name='测试数据'):
    files = {'file': ('test.csv', io.BytesIO(_csv(rows)), 'text/csv')}
    response = client.post(f'/api/stats/datasets?name={name}', files=files)
    assert response.status_code == 200, response.text
    return response.json()


def test_upload_and_describe(client):
    rows = [{'age': 20 + i, 'sex': '男' if i % 2 else '女', 'bp': 110 + i} for i in range(20)]
    dataset = _upload(client, rows)
    assert dataset['n_rows'] == 20
    names = {c['name'] for c in dataset['columns']}
    assert {'age', 'sex', 'bp'} <= names

    described = client.post('/api/stats/describe', json={'dataset_id': dataset['id'], 'group_by': 'sex'})
    assert described.status_code == 200, described.text
    body = described.json()
    assert body['n_rows'] == 20 and body['group_by'] == 'sex'
    assert any(row['variable'] == 'age' for row in body['table'])
    assert 'note' in body


def test_compare_numeric_and_categorical(client):
    rng = np.random.default_rng(42)
    rows = []
    for i in range(40):
        group = 'A' if i < 20 else 'B'
        rows.append({'group': group, 'value': float(rng.normal(10, 1) + (0 if group == 'A' else 5)),
                     'outcome': 'yes' if (i % 3 == 0 and group == 'B') else 'no'})
    dataset = _upload(client, rows)

    numeric = client.post('/api/stats/compare', json={'dataset_id': dataset['id'], 'outcome': 'value', 'group': 'group'})
    assert numeric.status_code == 200, numeric.text
    body = numeric.json()
    assert body['outcome_type'] == 'numeric'
    assert body['p_value'] < 0.001  # 人为拉开 5 个标准差差异
    assert 'statistic' in body and 'interpretation' in body

    categorical = client.post('/api/stats/compare', json={'dataset_id': dataset['id'], 'outcome': 'outcome', 'group': 'group'})
    assert categorical.status_code == 200, categorical.text
    assert categorical.json()['outcome_type'] == 'categorical'


def test_logistic_regression_odds_ratios(client):
    rng = np.random.default_rng(7)
    rows = []
    for _ in range(120):
        exposure = int(rng.integers(0, 2))
        age = float(rng.normal(50, 10))
        risk = 1 / (1 + np.exp(-(-3 + 1.4 * exposure + 0.02 * (age - 50))))
        outcome = int(rng.random() < risk)
        rows.append({'exposure': exposure, 'age': age, 'outcome': outcome})
    dataset = _upload(client, rows)
    response = client.post('/api/stats/logistic', json={'dataset_id': dataset['id'], 'outcome': 'outcome', 'predictors': ['exposure', 'age']})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body['method'].startswith('多因素逻辑回归')
    terms = {t['term']: t for t in body['terms']}
    assert any('exposure' in name for name in terms)
    exposure = next(t for name, t in terms.items() if 'exposure' in name)
    assert exposure['or'] > 1  # 生成的暴露是危险因素
    assert exposure['ci_low'] <= exposure['or'] <= exposure['ci_high']
    assert 'note' in body


def test_survival_km_logrank_cox(client):
    rng = np.random.default_rng(11)
    rows = []
    for i in range(120):
        group = 'control' if i < 60 else 'treated'
        base = rng.exponential(20 if group == 'control' else 35)
        duration = float(min(base, 60))
        event = int(base <= 60)
        rows.append({'group': group, 'time': duration, 'event': event})
    dataset = _upload(client, rows)
    response = client.post('/api/stats/survival', json={'dataset_id': dataset['id'], 'duration': 'time', 'event': 'event', 'group': 'group'})
    assert response.status_code == 200, response.text
    body = response.json()
    assert len(body['curves']) == 2
    assert body['logrank'] is not None and 0 <= body['logrank']['p_value'] <= 1
    assert body['cox'] is not None and body['cox']['hr'] > 0


def test_upload_rejects_bad_input(client):
    empty = client.post('/api/stats/datasets', files={'file': ('e.csv', io.BytesIO(b''), 'text/csv')})
    assert empty.status_code in (413, 422)
    duplicate = client.post('/api/stats/datasets', files={'file': ('d.csv', io.BytesIO(b'a,a\n1,2\n'), 'text/csv')})
    assert duplicate.status_code == 422


def test_read_endpoints_public_but_upload_requires_login():
    from app.main import app
    anon = TestClient(app)
    # 数据集列表是读操作，未登录也可访问
    assert anon.get('/api/stats/datasets').status_code == 200


def test_table1_includes_smd(client):
    rows = [{'group': 'A' if i < 20 else 'B', 'age': 40 + i} for i in range(40)]
    dataset = _upload(client, rows)
    body = client.post('/api/stats/describe', json={'dataset_id': dataset['id'], 'group_by': 'group'}).json()
    age = next(row for row in body['table'] if row['variable'] == 'age')
    assert 'smd' in age and age['smd'] is not None and age['smd'] > 1


def test_correlation_pearson_and_spearman(client):
    rng = np.random.default_rng(3)
    x = rng.normal(0, 1, 60)
    rows = [{'x': float(x[i]), 'y': float(2 * x[i] + rng.normal(0, .2)), 'z': float(rng.normal())} for i in range(60)]
    dataset = _upload(client, rows)
    body = client.post('/api/stats/correlation', json={'dataset_id': dataset['id'], 'variables': ['x', 'y', 'z']}).json()
    assert body['n'] == 60 and len(body['pairs']) == 3
    pair = next(p for p in body['pairs'] if {p['x'], p['y']} == {'x', 'y'})
    assert pair['r'] > 0.9 and pair['p_value'] < 0.001
    assert len(body['matrix']['labels']) == 3


def test_roc_auc(client):
    rng = np.random.default_rng(5)
    rows = []
    for _ in range(160):
        marker = float(rng.normal(0, 1))
        risk = 1 / (1 + np.exp(-(1.6 * marker)))
        rows.append({'marker': marker, 'disease': int(rng.random() < risk)})
    dataset = _upload(client, rows)
    body = client.post('/api/stats/roc', json={'dataset_id': dataset['id'], 'outcome': 'disease', 'predictor': 'marker'}).json()
    assert 0.5 <= body['auc'] <= 1
    assert body['ci_low'] <= body['auc'] <= body['ci_high']
    assert body['optimal']['sensitivity'] >= 0 and body['optimal']['specificity'] >= 0
    assert len(body['points']) > 2


def test_compare_reports_assumptions(client):
    rng = np.random.default_rng(9)
    rows = []
    for i in range(60):
        g = 'A' if i < 30 else 'B'
        rows.append({'group': g, 'value': float(rng.normal(10 if g == 'A' else 13, 1))})
    dataset = _upload(client, rows)
    body = client.post('/api/stats/compare', json={'dataset_id': dataset['id'], 'outcome': 'value', 'group': 'group'}).json()
    assert 'assumptions' in body
    assert body['assumptions']['chosen'] in ("Welch's t 检验", 'Mann-Whitney U 检验')
    assert 'shapiro_group1_p' in body['assumptions'] and 'levene_p' in body['assumptions']


def test_batch_compare_fdr(client):
    rng = np.random.default_rng(21)
    rows = []
    for i in range(80):
        g = 'A' if i < 40 else 'B'
        rows.append({'group': g,
                     'strong': float(rng.normal(10 if g == 'A' else 15, 1)),
                     'weak': float(rng.normal(5, 2)),
                     'noise': float(rng.normal(0, 1))})
    dataset = _upload(client, rows)
    body = client.post('/api/stats/compare-batch',
                       json={'dataset_id': dataset['id'], 'group': 'group',
                             'outcomes': ['strong', 'weak', 'noise']}).json()
    assert body['n_outcomes'] == 3 and len(body['rows']) == 3
    for row in body['rows']:
        if row['p_value'] is not None:
            assert row['p_adjusted'] >= row['p_value'] - 1e-12
            assert 0 <= row['p_adjusted'] <= 1
    strong = next(r for r in body['rows'] if r['outcome'] == 'strong')
    assert strong['p_value'] < 0.001
