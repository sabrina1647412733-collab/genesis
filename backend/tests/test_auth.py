"""账号体系测试：注册、登录、鉴权、改密码；以及无账号无密码时不拦截。"""
import uuid

import pytest
from fastapi.testclient import TestClient

PASSWORD = 'genesis-pass-123'


def _unique_user():
    return 'user_' + uuid.uuid4().hex[:8]


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.delenv('GENESIS_PASSWORD', raising=False)
    monkeypatch.delenv('GENESIS_SESSION_SECRET', raising=False)
    monkeypatch.setenv('GENESIS_ALLOW_SIGNUP', '1')
    from app.main import app
    return TestClient(app)


@pytest.fixture(autouse=True)
def _clean_users():
    """测试库里的用户在用例之间清空，避免相互影响；每个用例从干净状态起步。"""
    from app.db import SessionLocal
    from app import models as m
    from sqlalchemy import delete
    with SessionLocal() as db:
        db.execute(delete(m.User))
        db.commit()
    yield


def test_auth_disabled_when_no_users_and_no_password(client):
    status = client.get('/api/auth/status').json()
    assert status['mode'] == 'open' and status['enabled'] is False and status['authenticated'] is True
    assert client.get('/api/species?limit=1').status_code == 200


def test_register_login_and_gate(client):
    username = _unique_user()
    response = client.post('/api/auth/register', json={'username': username, 'password': PASSWORD, 'display_name': '测试'})
    assert response.status_code == 200, response.text
    assert response.json()['user']['username'] == username
    assert response.json()['user']['is_admin'] is True  # 第一个账号是管理员
    assert 'genesis_session=' in response.headers.get('set-cookie', '')
    assert client.get('/api/auth/status').json()['authenticated'] is True
    assert client.get('/api/species?limit=1').status_code == 200

    assert client.post('/api/auth/logout').status_code == 200
    # 访客仍可浏览（GET 公开），但写操作需要登录
    assert client.get('/api/species?limit=1').status_code == 200
    assert client.post('/api/projects', json={'title': 'guest-写'}).status_code == 401
    assert client.get('/api/auth/status').json()['authenticated'] is False

    assert client.post('/api/auth/login', json={'username': username, 'password': 'wrong-pass-1'}).status_code == 401
    assert client.post('/api/auth/login', json={'username': username, 'password': PASSWORD}).status_code == 200
    assert client.get('/api/species?limit=1').status_code == 200


def test_duplicate_username_rejected(client):
    username = _unique_user()
    assert client.post('/api/auth/register', json={'username': username, 'password': PASSWORD}).status_code == 200
    client.post('/api/auth/logout')
    assert client.post('/api/auth/register', json={'username': username, 'password': PASSWORD}).status_code == 409


def test_invalid_username_and_short_password(client):
    assert client.post('/api/auth/register', json={'username': 'A B', 'password': PASSWORD}).status_code == 422
    assert client.post('/api/auth/register', json={'username': _unique_user(), 'password': 'short'}).status_code == 422


def test_forged_cookie_rejected(client):
    client.post('/api/auth/register', json={'username': _unique_user(), 'password': PASSWORD})
    client.post('/api/auth/logout')
    client.cookies.set('genesis_session', '9999999999:de305d54-75b4-431b-adb2-eb6b9e546014:0:deadbeef')
    # 伪造会话不能通过写操作
    assert client.post('/api/projects', json={'title': 'forged'}).status_code == 401


def test_change_password(client):
    username = _unique_user()
    client.post('/api/auth/register', json={'username': username, 'password': PASSWORD})
    assert client.post('/api/auth/change-password', json={'current_password': 'nope-nope', 'new_password': 'another-123'}).status_code == 403
    assert client.post('/api/auth/change-password', json={'current_password': PASSWORD, 'new_password': 'another-123'}).status_code == 200
    client.post('/api/auth/logout')
    assert client.post('/api/auth/login', json={'username': username, 'password': PASSWORD}).status_code == 401
    assert client.post('/api/auth/login', json={'username': username, 'password': 'another-123'}).status_code == 200


def test_me_requires_login(client):
    client.post('/api/auth/register', json={'username': _unique_user(), 'password': PASSWORD})
    assert client.get('/api/auth/me').status_code == 200
    client.post('/api/auth/logout')
    assert client.get('/api/auth/me').status_code == 401


def test_password_hash_roundtrip():
    from app.auth import hash_password, verify_password
    stored = hash_password('abc-123-xyz')
    assert stored.startswith('scrypt$')
    assert verify_password('abc-123-xyz', stored)
    assert not verify_password('abc-123-xyZ', stored)
    assert not verify_password('abc-123-xyz', 'garbage')
