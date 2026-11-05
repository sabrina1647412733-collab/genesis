"""Backup/restore smoke test without replacing any existing database or files."""
from pathlib import Path
from uuid import uuid4
import os,subprocess,sys
from dotenv import dotenv_values
from sqlalchemy.engine import make_url
from psycopg import connect,sql
ROOT=Path(__file__).resolve().parents[1];config=dotenv_values(ROOT/'.env')
url=make_url(config['DATABASE_URL']).set(database='genesis_test')
env=os.environ.copy();env['DATABASE_URL']=url.render_as_string(hide_password=False);env['GENESIS_STORAGE']=str(ROOT/'.runtime/test-storage')
backups=ROOT/'.runtime/backups';before=set(backups.iterdir()) if backups.exists() else set()
subprocess.run([sys.executable,'scripts/backup.py'],cwd=ROOT,env=env,check=True)
created=set(backups.iterdir())-before
assert len(created)==1
backup=created.pop();name='genesis_restore_'+uuid4().hex[:12]
with connect(host=url.host,port=url.port,user='genesis_admin',password=config['POSTGRES_ADMIN_PASSWORD'],dbname='postgres',autocommit=True) as admin:
    admin.execute(sql.SQL('CREATE DATABASE {} OWNER genesis').format(sql.Identifier(name)))
env['RESTORE_DATABASE_URL']=url.set(database=name).render_as_string(hide_password=False)
dest=ROOT/'.runtime'/name
subprocess.run([sys.executable,'scripts/restore.py',str(backup),'--storage',str(dest)],cwd=ROOT,env=env,check=True)
def connection(database):return connect(host=url.host,port=url.port,user=url.username,password=url.password,dbname=database)
with connection('genesis_test') as source,connection(name) as restored:
    for table in ['species','gene_sequences','analysis_jobs','alignment_results','phylogenetic_trees','research_artifacts']:
        query=sql.SQL('SELECT count(*) FROM {}').format(sql.Identifier(table))
        assert source.execute(query).fetchone()==restored.execute(query).fetchone()
    files=restored.execute('SELECT relative_path,sha256 FROM research_artifacts').fetchall()
    import hashlib
    for path,digest in files:assert hashlib.sha256((dest/path).read_bytes()).hexdigest()==digest
print('PASS: real pg_dump/pg_restore into new database; six table counts and all restored artifact hashes match.')
