"""Single-user password gate (opt-in).

Auth is enabled only when GENESIS_PASSWORD is set, so local development and the
existing tests keep working without credentials. When enabled, every /api route
except /api/health and /api/auth/* requires a signed session cookie; the SPA
itself stays public so it can render the login screen.
"""
import hashlib
import hmac
import os
import time

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

COOKIE = 'genesis_session'
SESSION_DAYS = 7
PUBLIC_API = {'/api/health'}
PUBLIC_PREFIX = '/api/auth/'
_ATTEMPTS: dict[str, list] = {}
MAX_ATTEMPTS = 5
WINDOW_SECONDS = 600


def password() -> str:
    return os.environ.get('GENESIS_PASSWORD', '')


def enabled() -> bool:
    return bool(password())


def _secret() -> str:
    return os.environ.get('GENESIS_SESSION_SECRET') or ('genesis-session:' + password())


def _sign(exp: str) -> str:
    return hmac.new(_secret().encode('utf-8'), exp.encode('utf-8'), hashlib.sha256).hexdigest()


def issue_token(days: int = SESSION_DAYS) -> str:
    exp = str(int(time.time()) + days * 86400)
    return f'{exp}.{_sign(exp)}'


def token_valid(token: str | None) -> bool:
    if not token or '.' not in token:
        return False
    exp, signature = token.split('.', 1)
    if not exp.isdigit():
        return False
    if int(exp) < time.time():
        return False
    return hmac.compare_digest(signature, _sign(exp))


def _client(request: Request) -> str:
    forwarded = request.headers.get('x-forwarded-for', '')
    return (forwarded.split(',')[0].strip() if forwarded else '') or (request.client.host if request.client else 'unknown')


def _blocked(key: str) -> bool:
    entry = _ATTEMPTS.get(key)
    if not entry:
        return False
    count, first = entry
    if time.time() - first > WINDOW_SECONDS:
        _ATTEMPTS.pop(key, None)
        return False
    return count >= MAX_ATTEMPTS


def _fail(key: str) -> None:
    entry = _ATTEMPTS.get(key)
    if not entry or time.time() - entry[1] > WINDOW_SECONDS:
        _ATTEMPTS[key] = [1, time.time()]
    else:
        entry[0] += 1


def _secure_cookie() -> bool:
    return os.environ.get('GENESIS_COOKIE_SECURE', '0') == '1'


router = APIRouter(prefix='/api/auth', tags=['auth'])


class LoginInput(BaseModel):
    password: str


@router.get('/status')
def auth_status(request: Request):
    if not enabled():
        return {'enabled': False, 'authenticated': True}
    return {'enabled': True, 'authenticated': token_valid(request.cookies.get(COOKIE))}


@router.post('/login')
def login(data: LoginInput, request: Request, response: Response):
    if not enabled():
        raise HTTPException(503, '服务器未配置访问密码（GENESIS_PASSWORD），暂不开放登录')
    key = _client(request)
    if _blocked(key):
        raise HTTPException(429, '尝试次数过多，请 10 分钟后再试')
    if not hmac.compare_digest(data.password, password()):
        _fail(key)
        raise HTTPException(401, '密码不正确')
    _ATTEMPTS.pop(key, None)
    response.set_cookie(COOKIE, issue_token(), max_age=SESSION_DAYS * 86400, httponly=True,
                        samesite='lax', secure=_secure_cookie(), path='/')
    return {'ok': True}


@router.post('/logout')
def logout(response: Response):
    response.delete_cookie(COOKIE, path='/')
    return {'ok': True}


class AuthMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        if not enabled():
            return await call_next(request)
        path = request.url.path
        if path in PUBLIC_API or path.startswith(PUBLIC_PREFIX) or not path.startswith('/api/'):
            return await call_next(request)
        if token_valid(request.cookies.get(COOKIE)):
            return await call_next(request)
        return JSONResponse(status_code=401, content={'detail': '需要登录后访问'})
