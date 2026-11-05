"""PostgreSQL only. No in-memory or SQLite persistence fallback."""
import os
from pathlib import Path
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.engine import URL
from sqlalchemy.orm import DeclarativeBase, sessionmaker

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / '.env', override=False)

class Base(DeclarativeBase):
    pass

url = os.getenv('DATABASE_URL', '')
if not url and os.getenv('POSTGRES_PASSWORD'):
    url = URL.create('postgresql+psycopg', username=os.getenv('POSTGRES_USER','genesis'),
        password=os.environ['POSTGRES_PASSWORD'], host=os.getenv('POSTGRES_HOST','127.0.0.1'),
        port=int(os.getenv('POSTGRES_PORT','5432')), database=os.getenv('POSTGRES_DB','genesis'))
if isinstance(url,str) and url and not url.startswith('postgresql+psycopg://'):
    raise RuntimeError('DATABASE_URL 必须使用 postgresql+psycopg://')
engine = create_engine(url, pool_pre_ping=True, pool_size=5, max_overflow=5,
                       connect_args={'connect_timeout': 5}) if url else None
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)

def get_db():
    if engine is None:
        from fastapi import HTTPException
        raise HTTPException(503, 'PostgreSQL 未配置，请设置 DATABASE_URL 并执行 Alembic 迁移')
    with SessionLocal() as session:
        yield session

def storage_root():
    path = Path(os.environ.get('GENESIS_STORAGE', ROOT / '.runtime/storage')).resolve()
    path.mkdir(parents=True, exist_ok=True)
    return path
