"""Consistent DB snapshot + immutable scientific files, no password arguments."""
from pathlib import Path
from datetime import datetime,timezone
import os,subprocess,shutil,tarfile,hashlib,json
from dotenv import dotenv_values
from sqlalchemy.engine import make_url
ROOT=Path(__file__).resolve().parents[1]
config={**dotenv_values(ROOT/'.env'),**os.environ}
url=make_url(config['DATABASE_URL'])
binary=shutil.which('pg_dump') or 'E:/AI-Platform/toolchain/genesis-postgresql/pgsql/bin/pg_dump.exe'
dest=ROOT/'.runtime/backups'/datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
dest.mkdir(parents=True,exist_ok=False)
env=os.environ.copy();env['PGPASSWORD']=url.password or ''
subprocess.run([binary,'-h',url.host or 'localhost','-p',str(url.port or 5432),'-U',url.username,'-d',url.database,
    '-Fc','--file',str(dest/'database.dump')],env=env,check=True)
storage=Path(config.get('GENESIS_STORAGE',ROOT/'.runtime/storage')).resolve()
with tarfile.open(dest/'storage.tar.gz','w:gz') as archive:archive.add(storage,arcname='storage')
manifest={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in dest.iterdir() if p.is_file()}
(dest/'checksums.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
print('Backup written:',dest)
