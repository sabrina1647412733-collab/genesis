"""Quiescent Windows release backup. Credentials never enter command arguments."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tarfile
from dotenv import dotenv_values
from sqlalchemy.engine import URL, make_url


def backup(root: Path, destination: Path, pg_dump: str):
    cfg = {**dotenv_values(root / '.env'), **os.environ}
    url = make_url(cfg['DATABASE_URL']) if cfg.get('DATABASE_URL') else URL.create(
        'postgresql+psycopg', username=cfg.get('POSTGRES_USER', 'genesis'),
        password=cfg['POSTGRES_PASSWORD'], host=cfg.get('POSTGRES_HOST', '127.0.0.1'),
        port=int(cfg.get('POSTGRES_PORT', '5432')), database=cfg.get('POSTGRES_DB', 'genesis'))
    storage = Path(cfg.get('GENESIS_STORAGE') or root / '.runtime/storage')
    if not storage.is_absolute(): storage = root / storage
    if not storage.is_dir(): raise RuntimeError('Scientific storage is missing. Update cancelled.')
    destination.mkdir(parents=True, exist_ok=False)
    env = os.environ.copy()
    env['PGPASSWORD'] = url.password or ''
    subprocess.run([pg_dump, '-h', url.host or 'localhost', '-p', str(url.port or 5432),
                    '-U', url.username, '-d', url.database, '-Fc', '-f', str(destination / 'database.dump')],
                   env=env, check=True)
    with tarfile.open(destination / 'storage.tar.gz', 'w:gz', compresslevel=1) as archive:
        archive.add(storage, arcname='storage')
    checksums = {}
    for name in ('database.dump', 'storage.tar.gz'):
        with (destination / name).open('rb') as stream:
            checksums[name] = hashlib.file_digest(stream, 'sha256').hexdigest()
    (destination / 'checksums.json').write_text(json.dumps(checksums, indent=2), encoding='utf-8')
    print('BACKUP_OK', destination)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--destination', type=Path, required=True)
    parser.add_argument('--pg-dump', required=True)
    args = parser.parse_args()
    backup(args.root.resolve(), args.destination.resolve(), args.pg_dump)
