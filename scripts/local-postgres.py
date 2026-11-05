"""Initialize a project-owned Windows PostgreSQL cluster on E:, no OS service."""
from pathlib import Path
import os
import secrets
import subprocess
import sys
from dotenv import dotenv_values
import psycopg
from psycopg import sql

ROOT=Path(__file__).resolve().parents[1]
BIN=Path(os.environ.get('GENESIS_PG_BIN','E:/AI-Platform/toolchain/genesis-postgresql/pgsql/bin'))
STATE=ROOT/'.runtime/postgres'
PORT='15432'
env_path=ROOT/'.env'
state=dotenv_values(env_path)
if 'POSTGRES_PASSWORD' not in state:
    password=secrets.token_urlsafe(32)
    admin=secrets.token_urlsafe(32)
    env_path.write_text(f'POSTGRES_USER=genesis\nPOSTGRES_DB=genesis\nPOSTGRES_PASSWORD={password}\nPOSTGRES_ADMIN_PASSWORD={admin}\nDATABASE_URL=postgresql+psycopg://genesis:{password}@127.0.0.1:{PORT}/genesis\nGENESIS_STORAGE={ROOT.as_posix()}/.runtime/storage\nMAFFT_HOME=E:/AI-Platform/toolchain/genesis-mafft/mafft-win\n',encoding='utf-8')
    state=dotenv_values(env_path)
def run(args,check=True):
    return subprocess.run([str(x) for x in args],check=check,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,text=True,
                          creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
if '--stop' in sys.argv:
    run([BIN/'pg_ctl.exe','-D',STATE,'-m','fast','-w','stop']);print('Project PostgreSQL stopped');sys.exit()
if not (STATE/'PG_VERSION').exists():
    STATE.parent.mkdir(parents=True,exist_ok=True)
    pw=ROOT/'.runtime/init-password.tmp'
    pw.write_text(state['POSTGRES_ADMIN_PASSWORD'],encoding='utf-8')
    try:
        result=run([BIN/'initdb.exe','-D',STATE,'-U','genesis_admin','-A','scram-sha-256','--pwfile',pw,'--encoding=UTF8','--locale=C'])
    finally: pw.unlink(missing_ok=True)
    with (STATE/'postgresql.conf').open('a',encoding='utf-8') as f:
        f.write("\nlisten_addresses = '127.0.0.1'\nport = 15432\nmax_connections = 40\nshared_buffers = '64MB'\nlogging_collector = off\n")
if run([BIN/'pg_ctl.exe','-D',STATE,'status'],check=False).returncode:
    run([BIN/'pg_ctl.exe','-D',STATE,'-l',ROOT/'.runtime/postgres.log','-w','start'])
with psycopg.connect(host='127.0.0.1',port=PORT,user='genesis_admin',password=state['POSTGRES_ADMIN_PASSWORD'],dbname='postgres',autocommit=True) as conn:
    if not conn.execute("SELECT 1 FROM pg_roles WHERE rolname='genesis'").fetchone():
        conn.execute(sql.SQL('CREATE ROLE genesis LOGIN PASSWORD {}').format(sql.Literal(state['POSTGRES_PASSWORD'])))
    for name in ['genesis','genesis_test']:
        if not conn.execute('SELECT 1 FROM pg_database WHERE datname=%s',(name,)).fetchone():
            conn.execute(sql.SQL('CREATE DATABASE {} OWNER genesis').format(sql.Identifier(name)))
print('PostgreSQL ready: 127.0.0.1:15432; databases genesis and genesis_test. Credentials remain in ignored .env.')
