"""Restore into an EMPTY database and a NEW storage directory only."""
from pathlib import Path
import os,subprocess,shutil,tarfile,json,hashlib,argparse
import psycopg
from sqlalchemy.engine import make_url
parser=argparse.ArgumentParser();parser.add_argument('backup');parser.add_argument('--storage',required=True)
args=parser.parse_args()
if not os.environ.get('RESTORE_DATABASE_URL'):raise RuntimeError('Set RESTORE_DATABASE_URL to a separate EMPTY PostgreSQL database')
url=make_url(os.environ['RESTORE_DATABASE_URL'])
with psycopg.connect(host=url.host,port=url.port or 5432,user=url.username,password=url.password,dbname=url.database) as conn:
    if conn.execute("SELECT count(*) FROM information_schema.tables WHERE table_schema='public'").fetchone()[0]:
        raise RuntimeError('Target database is not empty; nothing was overwritten')
backup=Path(args.backup).resolve();dest=Path(args.storage).resolve()
if dest.exists():raise RuntimeError('Storage target must be a NEW directory')
for name,digest in json.loads((backup/'checksums.json').read_text()).items():
    if name not in {'database.dump','storage.tar.gz'}:raise RuntimeError('Invalid backup manifest')
    if hashlib.sha256((backup/name).read_bytes()).hexdigest()!=digest:raise RuntimeError('Backup checksum mismatch')
with tarfile.open(backup/'storage.tar.gz') as archive:
    for member in archive.getmembers():
        if not (member.name=='storage' or member.name.startswith('storage/')) or member.issym() or member.islnk():raise RuntimeError('Unsafe backup entry')
    dest.parent.mkdir(parents=True,exist_ok=True)
    # A temporary sibling extraction directory avoids writing into an existing tree.
    import tempfile
    with tempfile.TemporaryDirectory(prefix='genesis-restore-',dir=dest.parent) as staging:
        archive.extractall(staging,filter='data')
        Path(staging,'storage').rename(dest)
binary=shutil.which('pg_restore') or 'E:/AI-Platform/toolchain/genesis-postgresql/pgsql/bin/pg_restore.exe'
env=os.environ.copy();env['PGPASSWORD']=url.password or ''
subprocess.run([binary,'-h',url.host or 'localhost','-p',str(url.port or 5432),'-U',url.username,'-d',url.database,
    '--no-owner','--no-privileges','--exit-on-error',str(backup/'database.dump')],env=env,check=True)
print('Restored database and files. Set DATABASE_URL and GENESIS_STORAGE to these new targets before starting API.')
