"""Password gate behaviour: disabled without GENESIS_PASSWORD, enforced with it."""
import importlib

import pytest
from fastapi.testclient import TestClient


def _client():
    from app.main import app
    return TestClient(app)


def test_auth_disabled_when_password_unset(monkeypatch):
    monkeypatch.delenv('GENESIS_PASSWORD', raising=False)
    client = _client()
    status = client.get('/api/auth/status').json()
    assert status == {'enabled': False, 'authenticated': True}
    # Data stays reachable in local development / tests.
    assert client.get('/api/species?limit=1').status_code == 200


def test_password_gate(monkeypatch):
    monkeypatch.setenv('GENESIS_PASSWORD', 'correct-horse-battery')
    monkeypatch.delenv('GENESIS_SESSION_SECRET', raising=False)
    client = _client()

    status = client.get('/api/auth/status').json()
    assert status['enabled'] is True and status['authenticated'] is False

    # Health is public, data is not.
    assert client.get('/api/health').status_code == 200
    assert client.get('/api/species?limit=1').status_code == 401

    # Wrong password is rejected and does not set a usable session.
    assert client.post('/api/auth/login', json={'password': 'nope'}).status_code == 401
    assert client.get('/api/species?limit=1').status_code == 401

    # Correct password sets an HttpOnly session cookie.
    response = client.post('/api/auth/login', json={'password': 'correct-horse-battery'})
    assert response.status_code == 200
    assert response.json() == {'ok': True}
    set_cookie = response.headers.get('set-cookie', '')
    assert 'genesis_session=' in set_cookie and 'HttpOnly' in set_cookie
    assert client.get('/api/species?limit=1').status_code == 200
    assert client.get('/api/auth/status').json()['authenticated'] is True

    # Logout clears it.
    assert client.post('/api/auth/logout').status_code == 200
    assert client.get('/api/species?limit=1').status_code == 401


def test_forged_or_expired_cookie_rejected(monkeypatch):
    monkeypatch.setenv('GENESIS_PASSWORD', 'secret-pass')
    client = _client()
    client.cookies.set('genesis_session', '9999999999.deadbeef')
    assert client.get('/api/species?limit=1').status_code == 401
    from app.auth import issue_token
    client.cookies.set('genesis_session', issue_token(days=-1))
    assert client.get('/api/species?limit=1').status_code == 401


def test_login_is_rate_limited(monkeypatch):
    monkeypatch.setenv('GENESIS_PASSWORD', 'secret-pass')
    import app.auth as auth
    auth._ATTEMPTS.clear()
    client = _client()
    for _ in range(auth.MAX_ATTEMPTS):
        assert client.post('/api/auth/login', json={'password': 'wrong'}).status_code == 401
    assert client.post('/api/auth/login', json={'password': 'wrong'}).status_code == 429
    auth._ATTEMPTS.clear()
