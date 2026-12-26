#!/bin/bash
set -euo pipefail
umask 077
[[ ${GITHUB_SHA:?} =~ ^[a-f0-9]{40}$ ]]
test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
dir=$(mktemp -d -p "${RUNNER_TEMP:?}")
cp infra/activate infra/shoot/{Caddyfile,compose.yaml,backup.py,monitor.py,image-config.py} "$dir/"
chmod 700 "$dir/activate"
cp apps/android/app/build/outputs/apk/cloud/release/app-cloud-release.apk "$dir/cloud.apk"
tar -cf "$dir/migrations.tar" services/api/migrations
npm ci --ignore-scripts --no-audit
npm sbom --sbom-format=cyclonedx --omit=dev >"$dir/libraries.json"
image=instasnap:$GITHUB_SHA
docker save "$image" | gzip -1 >"$dir/image.tar.gz"
read -r code version <"$RUNNER_TEMP/version"
cd "$dir"
printf '%s\n' "$GITHUB_SHA" >revision
python3 image-config.py <image.tar.gz >image-id
printf '{"sha":"%s","image":"%s","versionCode":%s,"versionName":"%s","api":1,"schema":2,"feature":"instasnap-4.0","apkSha256":"%s"}\n' "$GITHUB_SHA" "$(cat image-id)" "$code" "$version" "$(sha256sum cloud.apk | cut -d' ' -f1)" >manifest.json
sha256sum ./* >SHA256SUMS
tar -cf "$RUNNER_TEMP/release.tar" ./
printf '### Android %s (%s)\n\nCommit `%s`\n\nImage `%s`\n\nAPK SHA-256 `%s`\n' "$version" "$code" "$GITHUB_SHA" "$(cat image-id)" "$(sha256sum cloud.apk | cut -d' ' -f1)" >> "$GITHUB_STEP_SUMMARY"
