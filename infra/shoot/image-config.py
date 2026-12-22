"""Read the portable Docker config digest across classic and containerd image stores."""
import hashlib
import json
import sys
import tarfile

digests = {}
manifest = []
with tarfile.open(fileobj=sys.stdin.buffer, mode="r|*") as archive:
    for item in archive:
        if not item.isfile() or item.size > 8388608:
            continue
        data = archive.extractfile(item).read()
        digests[item.name] = 'sha256:' + hashlib.sha256(data).hexdigest()
        if item.name == 'manifest.json':
            manifest = json.loads(data)
while sys.stdin.buffer.read(65536):
    pass
if len(manifest) != 1:
    sys.exit('Expected exactly one image in release')
print(digests[manifest[0]['Config']])
