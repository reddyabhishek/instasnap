"""Fail the build on accidental publication of local-only inputs."""
from pathlib import Path
import re
import subprocess

files = subprocess.check_output(['git','ls-files','-z']).decode().strip('\0').split('\0')
for name in files:
    if re.search(r'(^|/)(\.private|\.env|InstaSnap_.*md|PRD.md|google-services.json|service-account.*json)|\.(p12|key|pem|crt|jks|apk|aab|mp4|dump|tfvars|tfstate|age)$', name):
        raise SystemExit('Private path in index')
    path = Path(name)
    if not path.is_file():
        continue
    data = path.read_bytes()
    if re.search(rb'-----BEGIN (?:\w+ )?PRIVATE KEY-----|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|github_pat_[A-Za-z0-9_]{40,}', data):
        raise SystemExit('Check credential in '+name)
    if name.startswith('.github/workflows/'):
        assert b'pull_request_target' not in data
        if name.endswith('/release.yml'):
            assert all(k in data for k in [b'workflow_call:', b'environment: shoot', b"== 'refs/heads/main'", b"== 'workflow_dispatch'", b'if: always()'])
            assert set(re.findall(rb'secrets\.(\w+)',data)) == {b'ANDROID_KEYSTORE_BASE64', b'ANDROID_KEY_PASSWORD', b'SHOOT_HOST', b'SHOOT_INSTANCE', b'AWS_PROJECT'}
        else:
            assert b'secrets.' not in data
        if name.endswith('/deploy.yml'):
            assert b'workflow_dispatch:' in data and b'pull_request' not in data and b'push:' not in data
        elif not name.endswith('/release.yml'):
            assert b'id-token: write' not in data
        for action in re.findall(rb'uses: (\S+)', data):
            assert action.startswith(b'./') or re.fullmatch(rb'[\w/-]+@[a-f0-9]{40}',action)
sql = sorted(Path('services/api/migrations').glob('*.sql'))
assert [p.name for p in sql] == ['001.sql'], 'Review migration order, compatibility and runner'
assert 'USER node' in Path('Dockerfile').read_text()
assert 'condition     = var.cloud_authorized' in Path('infra/main.tf').read_text()
assert 'MEDIA_BUCKET: ""' in Path('compose.yaml').read_text()
print('Source and release policy checks passed')
