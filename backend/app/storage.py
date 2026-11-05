"""Generated relative storage keys only; uploaded names never become disk paths."""
import hashlib
import os
from pathlib import PurePosixPath
from uuid import uuid4
from sqlalchemy import event
from sqlalchemy.orm import Session
from .db import storage_root

def resolve_key(key):
    p = PurePosixPath(key)
    if p.is_absolute() or '..' in p.parts or '\\' in key or ':' in key:
        raise ValueError('非法文件存储键')
    root = storage_root()
    path = (root / key).resolve()
    if not path.is_relative_to(root) or path == root:
        raise ValueError('文件路径越界')
    return path

def write_file(session, data: bytes, folder: str, suffix: str):
    key = f'{folder}/{uuid4().hex}{suffix}'
    path = resolve_key(key)
    path.parent.mkdir(parents=True, exist_ok=True)
    path = resolve_key(key)
    with path.open('xb') as f:
        os.chmod(path, 0o600)
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    session.info.setdefault('created_files', []).append(key)
    return key, len(data), hashlib.sha256(data).hexdigest()

def verified_file(key, sha256):
    path = resolve_key(key)
    if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != sha256:
        raise ValueError('文件缺失或完整性校验失败')
    return path

@event.listens_for(Session, 'after_rollback')
def rollback_files(session):
    for key in session.info.pop('created_files', []):
        resolve_key(key).unlink(missing_ok=True)

@event.listens_for(Session, 'after_commit')
def keep_files(session):
    session.info.pop('created_files', None)
