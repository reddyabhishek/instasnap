"""Local operations. Only the named set and isolated fixture projects are addressable."""
import datetime
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess as sp
import sys
import time

os.umask(0o077)
os.chdir(Path(__file__).resolve().parents[1])
stage = os.getenv("CREW_STAGE", "")
if stage and not re.fullmatch("check[0-9a-f]{12}", stage):
    sys.exit("Invalid staging name")
project = stage or "instasnap"
home = Path(".private") / stage
tls = Path(".private/tls")
host = (tls / "host").read_text().strip()
if stage and host != 'localhost':
    sys.exit("Use a separate localhost checkout for disposable staging")
port = "19443" if stage else "8443"
origin = "https://localhost:" + port if host == "localhost" else "https://" + host
os.environ.update(ORIGIN=origin, SET_BIND="127.0.0.1:"+port if host == "localhost" else "443")
for key in ["POSTGRES_PASSWORD","MEDIA_BUCKET","GOOGLE_APPLICATION_CREDENTIALS","COMPOSE_FILE"]:
    os.environ.pop(key, None)
store = Path(os.getenv("BACKUP_ROOT", home / "backups"))
keyfile = home / "backup.agekey"
cmd = sys.argv[1]
if not (home / 'env').is_file():
    sys.exit("No local Compose environment")
if not stage and (home / 'image').exists():
    os.environ['APP_IMAGE'] = (home / 'image').read_text().strip()

def compose(name):
    return ['docker','compose','--env-file',str(home/'env'),'-p',name,'-f','compose.yaml'] + (
        ['-f','tests/recovery.yaml'] if stage else []) + ['--profile','set']

def run(*args, **kw):
    return sp.run(args, check=True, **kw)

def output(*args, **kw):
    return sp.check_output(args, **kw).decode().strip()

def sql(query, name=project):
    return output(*compose(name),'exec','-T','db','psql','-XqAt','-v','ON_ERROR_STOP=1','-U','film','-c',query)

def pipe(left, right, target=None, data=None):
    # Check both sides. Partial writes must never become restore points.
    with sp.Popen(left,stdout=sp.PIPE,stdin=sp.PIPE if data is not None else None) as src:
        with sp.Popen(right,stdin=src.stdout,stdout=target) as dst:
            src.stdout.close()
            if data is not None:
                src.stdin.write(data)
                src.stdin.close()
            a,b = src.wait(),dst.wait()
            if a or b:
                raise RuntimeError(f"Stream failed ({a}, {b})")

def digest(p):
    h=hashlib.sha256()
    with p.open('rb') as f:
        for part in iter(lambda:f.read(1024*1024), b''):
            h.update(part)
    return h.hexdigest()

def verify(directory):
    files=['db.age','files.age','manifest.age']
    expected=''.join(digest(directory/f)+'  '+f+'\n' for f in files)
    if (directory/'SHA256SUMS').read_text()!=expected:
        sys.exit("Backup checksum mismatch")

manifest_sql="""SELECT json_build_object(
 'project',id,'revision',revision,'epoch',epoch,'accounts',(SELECT count(*) FROM account),
 'scenes',(SELECT count(*) FROM scene),'takes',(SELECT count(*) FROM take),
 'messages',jsonb_array_length(state->'messages'),
 'assets',(SELECT coalesce(jsonb_object_agg(id, versions),'{}') FROM asset),
 'pending',(SELECT count(*) FROM asset WHERE status<>'ready')) FROM project"""

def backup():
    if 'BACKUP_ROOT' in os.environ and not store.is_dir():
        sys.exit("Backup destination offline")
    if not keyfile.exists():
        if list(store.glob('*/db.age')):
            sys.exit("Restore backup identity first")
        run('age-keygen','-o',str(keyfile),stderr=sp.DEVNULL)
    recipient=output('age-keygen','-y',keyfile)
    encrypt=['age','-r',recipient]
    stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    directory=store/('.partial-'+stamp)
    directory.mkdir(parents=True)
    # Pin before the exported snapshot. Reject a race with a new or changed asset.
    sql(f"INSERT INTO backup_asset(backup,asset) SELECT '{stamp}',id FROM asset")
    db=compose(project)+['exec','-T','db']
    with sp.Popen(db+['psql','-XqAt','-v','ON_ERROR_STOP=1','-U','film'],
                  stdin=sp.PIPE,stdout=sp.PIPE,text=True) as ps:
        try:
            ps.stdin.write("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SELECT pg_export_snapshot();\n"+manifest_sql+";\n"+
                f"SELECT count(*) FROM asset WHERE id NOT IN (SELECT asset FROM backup_asset WHERE backup='{stamp}');\n")
            ps.stdin.flush()
            snapshot=ps.stdout.readline().strip()
            manifest=json.loads(ps.stdout.readline())
            if int(ps.stdout.readline()) or manifest['pending']:
                sys.exit("New or unfinished uploads. Resolve and retry before marking protected.")
            names=[]
            for uid,versions in manifest['assets'].items():
                if not re.fullmatch('[a-f0-9-]{36}',uid) or 'source' not in versions:
                    sys.exit("Invalid media manifest")
                for name in versions:
                    if name not in ('source','small','poster','play','fallback'):
                        sys.exit("Unexpected version")
                    names.append(uid+'/'+name+'\n')
            required=sum(v['size'] for versions in manifest['assets'].values() for v in versions.values())
            if shutil.disk_usage(store).free <= required + int(sql("SELECT pg_database_size('film')")):
                sys.exit("Insufficient backup space")
            with (directory/'db.age').open('xb') as f:
                pipe(db+['pg_dump','-U','film','-Fc','--snapshot='+snapshot,'film'],encrypt,f)
        finally:
            ps.stdin.close()
    if ps.returncode:
        sys.exit("Snapshot failed")
    with (directory/'files.age').open('xb') as f:
        pipe(compose(project)+['exec','-T','api','tar','-C','/media-store','-cf','-','-T','-'],encrypt,f,''.join(names).encode())
    with (directory/'manifest.age').open('xb') as f:
        run(*encrypt,input=json.dumps(manifest).encode(),stdout=f)
    files=['db.age','files.age','manifest.age']
    (directory/'SHA256SUMS').write_text(''.join(digest(directory/f)+'  '+f+'\n' for f in files))
    verify(directory)
    directory.rename(store/stamp)
    (home/'last-backup').write_text(str(manifest['takes']))
    print(store/stamp,flush=True)

def restore(directory):
    start=time.monotonic()
    verify(directory)
    decrypt=['age','-d','-i',str(keyfile)]
    manifest=json.loads(output(*decrypt,directory/'manifest.age'))
    name="restore"+secrets.token_hex(8)
    c=compose(name)
    print("Isolated restore",name,flush=True)
    if output('docker','volume','ls','-q','--filter','label=com.docker.compose.project='+name):
        sys.exit("Restore target in use")
    run(*c,'up','-d','--wait','db')
    pipe(decrypt+[directory/'db.age'],c+['exec','-T','db','pg_restore','-U','film','--no-owner','--single-transaction','-d','film'])
    if json.loads(sql(manifest_sql,name)) != manifest:
        sys.exit("Restored database differs from manifest")
    sql('DELETE FROM session; UPDATE device SET revoked=true,pairing=null,credential=null;',name)
    api=c+['run','--rm','--no-deps','-T','api']
    pipe(decrypt+[directory/'files.age'],api+['tar','-C','/media-store','-xf','-'])
    run(*api,'node','--input-type=module',input=b"""
import {db} from './services/api/db.ts'
import {hashFile,pathFor} from './services/api/storage.ts'
for (const a of (await db.query('SELECT id,versions FROM asset')).rows)
  for(const [key,v] of Object.entries(a.versions))
    if(await hashFile(pathFor(a.id,key))!==v.sha)throw Error('Bad media checksum')
await db.end()
""")
    print('Database counts and media verified in %.1fs'%(time.monotonic()-start))
    (home/'restored').write_text(name)

def ready():
    run('curl','-fsS','--max-time','5','--cacert',tls/'ca.crt',origin+'/api/v1/ready')

def watch():
    now=time.time()
    marker=home/'last-backup'
    age=now-marker.stat().st_mtime if marker.exists() else float('inf')
    shoot=(home/'shoot.lock').exists()
    if shoot and age>7200:
        print('ALERT backup overdue',file=sys.stderr)
    used=shutil.disk_usage(store if store.exists() else home)
    if used.used/used.total>=.8:
        print('ALERT disk at least',90 if used.used/used.total>=.9 else 80,'percent full',file=sys.stderr)
    if sql("SELECT count(*) FROM asset WHERE status='failed' OR (status IN ('queued','processing') AND created<now()-interval '15 minutes')")!='0':
        print('ALERT media failure or backlog',file=sys.stderr)
    if age>=(3300 if shoot else 85800) or marker.read_text()!=sql("SELECT count(*) FROM take"):
        backup()
    ready()

def rollout():
    if stage or len(sys.argv)!=3:
        sys.exit("Use deploy VERSION_CODE or rollback previous")
    c=compose(project)
    previous=home/'previous-image'
    current=output('docker','inspect','--format','{{.Image}}',output(*c,'ps','-q','api'))
    if cmd=='rollback':
        if sys.argv[2]!='previous':
            sys.exit('Explicitly select previous')
        target=previous.read_text().strip()
    else:
        if not sys.argv[2].isdigit():
            sys.exit('Local releases only')
        release=home/'releases'/sys.argv[2]
        run('shasum','-a','256','-c','SHA256SUMS',cwd=release)
        info=json.loads((release/'version.json').read_text())
        if info['schema'] not in (1,2) or info['api']!=1 or (release/'compose.yaml').read_bytes()!=Path('compose.yaml').read_bytes():
            sys.exit("Compatibility review required")
        target=info['image']
        if output('docker','image','inspect','--format','{{index .Config.Labels "org.opencontainers.image.revision"}}',target)!=info['commit']:
            sys.exit("Release revision mismatch")
    def tag(image):
        if not re.fullmatch('sha256:[0-9a-f]{64}',image):
            sys.exit('Invalid image ID')
        ref='instasnap:local-'+image[7:]
        run('docker','tag',image,ref)
        return ref
    if (home/'shoot.lock').exists() or sql('SELECT run IS NULL FROM project')!='t':
        sys.exit('Shoot lock or take active')
    if sql("SELECT to_regclass('public.playback') IS NOT NULL")=='t' and sql('SELECT EXISTS(SELECT 1 FROM playback WHERE ended IS NULL)')=='t':
        sys.exit('End playback first')
    if current==target:
        ready()
        return
    backup()
    old=tag(current)
    new=tag(target)
    def start(ref):
        os.environ['APP_IMAGE']=ref
        run(*c,'up','-d','--no-build','--wait','--wait-timeout','90','api','media','scheduler','caddy')
        for role in ('api','media','scheduler'):
            actual=output('docker','inspect','--format','{{.Image}}',output(*c,'ps','-q',role))
            if actual!='sha256:'+ref.split('local-')[1]:
                raise RuntimeError('Deployed image mismatch')
        for _ in range(30):
            try:
                ready()
                break
            except sp.CalledProcessError:
                time.sleep(1)
        else:
            raise RuntimeError('Readiness failed')
        (home/'image').write_text(ref)
    # Hold the project row while draining writers so no take can start after the check.
    stopped=False
    try:
        with sp.Popen(c+['exec','-T','db','psql','-XqAt','-v','ON_ERROR_STOP=1','-U','film'],
                      stdin=sp.PIPE,stdout=sp.PIPE,text=True) as ps:
            try:
                ps.stdin.write("BEGIN; SELECT run IS NULL AND NOT EXISTS(SELECT FROM asset WHERE status<>'ready') FROM project FOR UPDATE;\n")
                ps.stdin.flush()
                if ps.stdout.readline().strip()!='t' or (home/'shoot.lock').exists():
                    sys.exit("Stop takes and resolve uploads first")
                stopped=True
                run(*c,'stop','api','media','scheduler')
            finally:
                ps.stdin.close()
        previous.write_text(current)
        start(new)
        if cmd=='deploy':
            downloads=home/'downloads'
            downloads.mkdir(exist_ok=True)
            downloads.chmod(0o755)  # Parent .private is 0700. Container user needs traversal.
            for apk in release.glob('*.apk'):
                temp=downloads/(apk.name+'.new')
                shutil.copyfile(apk,temp)
                temp.chmod(0o644)
                temp.replace(downloads/apk.name)
        print('Local rollout verified',target)
    except Exception:
        if stopped:
            start(old)
        raise

if cmd=='status':
    print('Local',origin,'shoot lock',(home/'shoot.lock').exists())
    print('active take, stored takes, pending media',sql("SELECT run IS NOT NULL,(SELECT count(*) FROM take),(SELECT count(*) FROM asset WHERE status<>'ready') FROM project"))
    ready()
    sys.exit()
lock=(home/'operation.lock').open('a')
fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
if cmd in ('deploy','rollback'):
    rollout()
elif cmd=='backup':
    backup()
elif cmd=='restore' and len(sys.argv)==3:
    restore(Path(sys.argv[2]))
elif cmd=='watch':
    watch()
elif cmd=='verify' and len(sys.argv)==3:
    verify(Path(sys.argv[2]))
else:
    sys.exit("Specify backup, restore DIRECTORY, verify DIRECTORY, watch or status")
