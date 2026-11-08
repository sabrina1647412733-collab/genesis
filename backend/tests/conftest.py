"""All persistence tests run against a real isolated PostgreSQL test database."""
import os
from pathlib import Path
from dotenv import dotenv_values
from sqlalchemy.engine import make_url
import pytest

ROOT=Path(__file__).resolve().parents[2]
config=dotenv_values(ROOT/'.env')
url=os.environ.get('GENESIS_TEST_DATABASE_URL')
if not url:
    local=make_url(config['DATABASE_URL'])
    if local.host not in {'127.0.0.1','localhost'}:raise RuntimeError('请显式配置隔离的 GENESIS_TEST_DATABASE_URL')
    url=local.set(database='genesis_test').render_as_string(hide_password=False)
if make_url(url).database!='genesis_test':raise RuntimeError('测试只允许 genesis_test 数据库，禁止连接正式数据库')
os.environ['DATABASE_URL']=url
os.environ['GENESIS_STORAGE']=str(ROOT/'.runtime/test-storage')
os.environ.setdefault('MAFFT_HOME',config.get('MAFFT_HOME',''))
os.environ['TEMP']=str(ROOT/'.runtime/tmp')
os.environ['TMP']=os.environ['TEMP']
Path(os.environ['TEMP']).mkdir(parents=True,exist_ok=True)

@pytest.fixture(scope='session',autouse=True)
def migrated_postgres():
    from alembic.config import Config
    from alembic import command
    from app.db import SessionLocal
    from app.seed import seed
    command.upgrade(Config(str(ROOT/'backend/alembic.ini')),'head')
    with SessionLocal() as db:seed(db)

@pytest.fixture(autouse=True)
def isolate_accounts():
    """每个测试结束后清空 users，避免账号让鉴权中间件影响其它测试文件的写操作。"""
    yield
    from sqlalchemy import delete
    from app.db import SessionLocal
    from app import models as m
    with SessionLocal() as db:
        db.execute(delete(m.User))
        db.commit()
