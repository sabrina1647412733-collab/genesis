"""账号体系 + 可选的单密码门禁。

两种模式并存：
1. 账号模式（推荐）：users 表存用户名 + scrypt 哈希密码；注册/登录后签发
   HMAC 签名会话 Cookie，Cookie 里带用户 id。
2. 单密码模式（兼容旧部署）：设置了 GENESIS_PASSWORD 且没有任何账号时，
   仍可用一个共享密码进入。

启用条件：数据库里已有用户，或设置了 GENESIS_PASSWORD。两者都没有时（本地
开发与测试）不拦截，保持可复现。
"""
import hashlib
import hmac
import os
import re
import secrets
import time
from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

from .db import get_db
from . import models as m

COOKIE = 'genesis_session'
SESSION_DAYS = 14
PUBLIC_API = {'/api/health'}
PUBLIC_PREFIX = '/api/auth/'
_ATTEMPTS: dict[str, list] = {}
MAX_ATTEMPTS = 8
WINDOW_SECONDS = 600
USERNAME_RE = re.compile(r'^[a-z0-9_]{3,40}$')

# ---------- 密码哈希（标准库 scrypt，无需外部依赖） ----------

def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode('utf-8'), salt=salt, n=2 ** 14, r=8, p=1, dklen=32)
    return 'scrypt$16384$8$1$' + salt.hex() + '$' + digest.hex()


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, n, r, p, salt_hex, digest_hex = stored.split('$')
        if scheme != 'scrypt':
            return False
        digest = hashlib.scrypt(password.encode('utf-8'), salt=bytes.fromhex(salt_hex),
                                n=int(n), r=int(r), p=int(p), dklen=len(digest_hex) // 2)
        return hmac.compare_digest(digest.hex(), digest_hex)
    except Exception:
        return False


# ---------- 会话令牌 ----------

def password_gate() -> str:
    return os.environ.get('GENESIS_PASSWORD', '')


def _secret() -> str:
    return os.environ.get('GENESIS_SESSION_SECRET') or ('genesis-session:' + (password_gate() or 'local-dev-secret'))


def _sign(payload: str) -> str:
    return hmac.new(_secret().encode('utf-8'), payload.encode('utf-8'), hashlib.sha256).hexdigest()


def issue_token(user_id: str, is_admin: bool, days: int = SESSION_DAYS) -> str:
    exp = str(int(time.time()) + days * 86400)
    payload = f'{exp}:{user_id}:{"1" if is_admin else "0"}'
    return payload + ':' + _sign(payload)


def parse_token(token: str | None) -> dict | None:
    if not token:
        return None
    parts = token.split(':')
    if len(parts) != 4:
        return None
    exp, user_id, admin, signature = parts
    if not exp.isdigit() or int(exp) < time.time():
        return None
    if not hmac.compare_digest(signature, _sign(f'{exp}:{user_id}:{admin}')):
        return None
    return {'user_id': user_id, 'is_admin': admin == '1'}


def issue_password_session(days: int = SESSION_DAYS) -> str:
    exp = str(int(time.time()) + days * 86400)
    return f'pw:{exp}:{_sign("pw:" + exp)}'


def password_session_valid(token: str | None) -> bool:
    if not token or not token.startswith('pw:'):
        return False
    parts = token.split(':')
    if len(parts) != 3:
        return False
    _, exp, signature = parts
    return exp.isdigit() and int(exp) >= time.time() and hmac.compare_digest(signature, _sign('pw:' + exp))


# ---------- 是否启用 / 谁在登录 ----------

def has_users(db: Session) -> bool:
    try:
        return (db.scalar(select(func.count()).select_from(m.User)) or 0) > 0
    except Exception:
        return False


def _client(request: Request) -> str:
    forwarded = request.headers.get('x-forwarded-for', '')
    return (forwarded.split(',')[0].strip() if forwarded else '') or (request.client.host if request.client else 'unknown')


def _blocked(key: str) -> bool:
    entry = _ATTEMPTS.get(key)
    if not entry:
        return False
    if time.time() - entry[1] > WINDOW_SECONDS:
        _ATTEMPTS.pop(key, None)
        return False
    return entry[0] >= MAX_ATTEMPTS


def _fail(key: str) -> None:
    entry = _ATTEMPTS.get(key)
    if not entry or time.time() - entry[1] > WINDOW_SECONDS:
        _ATTEMPTS[key] = [1, time.time()]
    else:
        entry[0] += 1


def current_user(request: Request, db: Session) -> m.User | None:
    parsed = parse_token(request.cookies.get(COOKIE))
    if not parsed:
        return None
    try:
        return db.get(m.User, UUID(parsed['user_id']))
    except Exception:
        return None


def request_authorised(request: Request, db: Session) -> bool:
    if parse_token(request.cookies.get(COOKIE)):
        return True
    if password_gate() and password_session_valid(request.cookies.get(COOKIE)):
        return True
    return False


# ---------- 路由 ----------

router = APIRouter(prefix='/api/auth', tags=['auth'])


class Credentials(BaseModel):
    username: str = Field(min_length=3, max_length=40)
    password: str = Field(min_length=8, max_length=200)
    display_name: str = Field(default='', max_length=80)


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=200)


def _user_payload(user: m.User) -> dict:
    return {'id': str(user.id), 'username': user.username,
            'display_name': user.display_name or user.username, 'is_admin': user.is_admin}


def _set_session(response: Response, user: m.User) -> None:
    response.set_cookie(COOKIE, issue_token(str(user.id), user.is_admin), max_age=SESSION_DAYS * 86400,
                        httponly=True, samesite='lax',
                        secure=os.environ.get('GENESIS_COOKIE_SECURE', '0') == '1', path='/')


@router.get('/status')
def auth_status(request: Request, db: Session = Depends(get_db)):
    if has_users(db):
        user = current_user(request, db)
        return {'mode': 'accounts', 'enabled': True, 'authenticated': user is not None,
                'user': _user_payload(user) if user else None,
                'allow_signup': os.environ.get('GENESIS_ALLOW_SIGNUP', '1') == '1'}
    if password_gate():
        ok = password_session_valid(request.cookies.get(COOKIE))
        return {'mode': 'password', 'enabled': True, 'authenticated': ok,
                'user': {'username': 'guest', 'display_name': '访客'} if ok else None, 'allow_signup': False}
    return {'mode': 'open', 'enabled': False, 'authenticated': True, 'user': None, 'allow_signup': False}


@router.post('/register')
def register(data: Credentials, request: Request, response: Response, db: Session = Depends(get_db)):
    if os.environ.get('GENESIS_ALLOW_SIGNUP', '1') != '1' and has_users(db):
        raise HTTPException(403, '本部署已关闭公开注册')
    username = data.username.strip().lower()
    if not USERNAME_RE.match(username):
        raise HTTPException(422, '用户名只能用小写字母、数字和下划线，3–40 位')
    key = _client(request)
    if _blocked(key):
        raise HTTPException(429, '尝试次数过多，请稍后再试')
    if db.scalar(select(m.User).where(m.User.username == username)):
        raise HTTPException(409, '该用户名已被占用')
    is_first = not has_users(db)
    user = m.User(username=username, display_name=data.display_name.strip() or username,
                  password_hash=hash_password(data.password), is_admin=is_first)
    db.add(user)
    db.flush()
    user.last_login_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(user)
    _set_session(response, user)
    return {'ok': True, 'user': _user_payload(user)}


@router.post('/login')
def login(data: Credentials, request: Request, response: Response, db: Session = Depends(get_db)):
    key = _client(request)
    if _blocked(key):
        raise HTTPException(429, '尝试次数过多，请稍后再试')
    username = data.username.strip().lower()
    user = db.scalar(select(m.User).where(m.User.username == username))
    if not user or not verify_password(data.password, user.password_hash):
        _fail(key)
        raise HTTPException(401, '用户名或密码不正确')
    _ATTEMPTS.pop(key, None)
    user.last_login_at = datetime.now(timezone.utc)
    db.commit()
    _set_session(response, user)
    return {'ok': True, 'user': _user_payload(user)}


@router.post('/password-login')
def password_login(data: PasswordChange, request: Request, response: Response, db: Session = Depends(get_db)):
    """兼容旧部署：没有账号时用共享密码进入。"""
    if not password_gate():
        raise HTTPException(400, '未启用共享密码模式，请使用账号登录')
    key = _client(request)
    if _blocked(key):
        raise HTTPException(429, '尝试次数过多，请稍后再试')
    if not hmac.compare_digest(data.current_password, password_gate()):
        _fail(key)
        raise HTTPException(401, '密码不正确')
    _ATTEMPTS.pop(key, None)
    response.set_cookie(COOKIE, issue_password_session(), max_age=SESSION_DAYS * 86400, httponly=True,
                        samesite='lax', secure=os.environ.get('GENESIS_COOKIE_SECURE', '0') == '1', path='/')
    return {'ok': True, 'user': {'username': 'guest', 'display_name': '访客'}}


@router.post('/logout')
def logout(response: Response):
    response.delete_cookie(COOKIE, path='/')
    return {'ok': True}


@router.get('/me')
def me(request: Request, db: Session = Depends(get_db)):
    user = current_user(request, db)
    if not user:
        raise HTTPException(401, '未登录')
    return _user_payload(user)


@router.post('/change-password')
def change_password(data: PasswordChange, request: Request, db: Session = Depends(get_db)):
    user = current_user(request, db)
    if not user:
        raise HTTPException(401, '未登录')
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(403, '当前密码不正确')
    if data.current_password == data.new_password:
        raise HTTPException(422, '新密码不能与当前密码相同')
    user.password_hash = hash_password(data.new_password)
    db.commit()
    return {'ok': True}


# ---------- 中间件 ----------

# 只读方法默认公开：访客可以浏览档案、数据集、已公开的结果；
# 写操作（新建项目、运行分析、上传、改名、删除）必须登录。
PUBLIC_METHODS = {'GET', 'HEAD', 'OPTIONS'}
WRITE_ALLOWLIST_PUBLIC = {'/api/auth/login', '/api/auth/register', '/api/auth/password-login',
                          '/api/auth/logout', '/api/auth/status'}


class AuthMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        if not path.startswith('/api/') or path in PUBLIC_API or path.startswith(PUBLIC_PREFIX):
            return await call_next(request)
        if request.method in PUBLIC_METHODS:
            return await call_next(request)
        if path in WRITE_ALLOWLIST_PUBLIC:
            return await call_next(request)
        from .db import SessionLocal
        try:
            with SessionLocal() as db:
                enabled = has_users(db) or bool(password_gate())
                if not enabled or request_authorised(request, db):
                    return await call_next(request)
        except Exception:
            # 数据库还没准备好（迁移中）时不拦截，交给具体接口报错。
            return await call_next(request)
        return JSONResponse(status_code=401, content={'detail': '这个操作需要登录后使用'})
