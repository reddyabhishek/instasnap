"""A recovery point exists only after its encrypted index is uploaded."""
from pathlib import Path
from datetime import datetime, timezone
import base64
import hashlib
import json
import subprocess
import sys
import tempfile
import uuid

import boto3

container, volume, release = sys.argv[1:]
bucket = Path('bucket').read_text().strip()
recipient = Path('backup-recipient').read_text().strip()
store = boto3.client('s3', region_name='ap-south-1')
stamp = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H%M%SZ-') + uuid.uuid4().hex
prefix = 'backups/' + stamp + '/'


def digest(path):
    with path.open('rb') as data:
        return hashlib.file_digest(data, 'sha256')


def encrypt(path, key):
    out = temp / 'content.age'
    with out.open('wb') as destination:
        subprocess.run(['/usr/local/bin/age', '-r', recipient, str(path)], stdout=destination, check=True)
    checksum = base64.b64encode(digest(out).digest()).decode()
    with out.open('rb') as body:
        store.put_object(Bucket=bucket, Key=key, Body=body, ChecksumSHA256=checksum)
    head = store.head_object(Bucket=bucket, Key=key, ChecksumMode='ENABLED')
    if head['ChecksumSHA256'] != checksum:
        raise RuntimeError('Backup checksum failed')
    return dict(key=key, sha256=digest(path).hexdigest(), checksum=checksum,
                version=head.get('VersionId'))


with tempfile.TemporaryDirectory(dir='.') as directory:
    temp = Path(directory)
    dump = temp / 'film.dump'
    with dump.open('wb') as stream:
        subprocess.run(['docker','exec',container,'pg_dump','-U','film','-Fc','film'],
                       stdout=stream, check=True)
    manifest = dict(database=encrypt(dump, prefix+'film.dump.age'),
                    release=json.loads((Path(release)/'manifest.json').read_text()), files={})
    cache = Path('media-index')
    known = json.loads(cache.read_text()) if cache.exists() else {}
    for path in Path(volume).rglob('*'):
        if not path.is_file() or path.name.endswith('.tmp'):
            continue
        sha = digest(path).hexdigest()
        if sha not in known:
            entry = encrypt(path, 'backups/media/'+sha+'-'+uuid.uuid4().hex+'.age')
            if entry['sha256'] != sha:
                raise RuntimeError('Media changed during copy')
            known[sha] = entry
        manifest['files'][str(path.relative_to(volume))] = known[sha]
    index = temp / 'index.json'
    index.write_text(json.dumps(manifest))
    encrypt(index, prefix+'index.json.age')
    index.write_text(json.dumps(known))
    index.replace(cache)
    Path('last-backup').write_text(stamp+'\n')
