# InstaSnap

Private film-prop social app with native Android, React administration, Fastify, PostgreSQL, persistent original media and a cue worker. The local stack and signed Android builds have been exercised on an Android 17 emulator. Physical camera, LAN and timing qualification remain open. Read [acceptance results](docs/acceptance-results.md) and [limitations](docs/known-limitations.md) before use. No production accounts or footage are supplied.

Read the [4.0 crew guide and verification map](docs/live-notifications.md) for device enrollment, native notifications, project access and recovery.

## Shoot deployment

Open [Build APK and deploy](https://github.com/reddyabhishek/instasnap/actions/workflows/deploy.yml), choose **Run workflow**, select **main** and **deploy**. A successful run serves one signed Android APK under the owner login in the control center’s portable project section. Use **stop** between shoots to back up and shut down compute. **Resume** starts the same release. Wait for a green result. Pull requests only run unprivileged checks.

## First run on the Mac

Use Terminal in the project folder. The setup script installs local Homebrew dependencies, npm packages, Playwright Chromium, Docker Desktop and Android command-line tools. Review the licences yourself. Finish Docker Desktop’s setup and wait for the engine to start.

```sh
cd ~/Documents/InstaSnap
bash scripts/mac-setup
export PATH="/opt/homebrew/opt/node@24/bin:$PATH"
bash scripts/verify
bash scripts/start set localhost
bash scripts/owner compose
```

The verification command uses a new loopback-only test cluster on port 18472 and services on 18189–18190. It never seeds the Compose database. For the standalone domain and file tests run npm test with Node 24.12 or newer. See [toolchain](docs/toolchain.md) for pins.

Open [the local control centre](https://localhost:8443). Create a fictional profile in Profiles, give it a unique username, display name and password, then upload crew assets in Content. After processing, select a ready file, author and format and save the post. Add it to the required Feeds list and publish. Pair phones from Devices on the TLS set server. For this configuration, run adb reverse tcp:8443 tcp:8443 on the selected USB device or emulator and enter https://localhost:8443 as its server. See [local TLS setup](docs/set-setup.md) for browser trust. No system trust setting is changed automatically.

## Set and release

For LAN operation, reserve the laptop's address. Archive the localhost TLS directory privately first if switching hosts. Replace SET_HOST with the reserved address only. The first command generates local certificates and starts the same persistent services. Use the second command on the first installation only. Keep the same .private directory for updates.

```sh
bash scripts/start set SET_HOST
bash scripts/owner compose
bash scripts/package-release "$(git rev-parse HEAD)"
bash scripts/deploy "$(cat .private/latest-code)"
bash scripts/device install
```

Successful release builds produce apps/android/app/build/outputs/apk/set/release/app-set-release.apk and apps/android/app/build/outputs/apk/cloud/release/app-cloud-release.apk. Check artifacts/version.json and apksigner output before distributing. Local APKs are excluded from source. Keep the PKCS12 and password files in .private/signing private and back them up separately in protected storage. Never publish them with an APK.

## Repository and deployment

The public source target is [reddyabhishek/instasnap](https://github.com/reddyabhishek/instasnap). Local film documents including docs/PRD.md, private keys, databases, media, environments and rehearsal screenshots stay excluded. For the original workspace with artifacts/instasnap.bundle, bash scripts/repository push attaches the reviewed history, checks the owner, origin and public visibility, and uses a normal fast-forward push. It stops if remote history differs. A normal clone uses standard Git.

Review the [shoot runbook and Free plan](docs/free-tier-deployment-plan.md) before a shoot. The [shoot checklist](docs/shoot-checklist.md) covers the disconnected workflow. Use [local release procedures](docs/rollback.md) for packaging and updates. Signing is restricted to the protected shoot environment. A signed set build requires the correct host CA.

## Guides

[Architecture](docs/architecture.md) · [API](docs/api.md) · [Operator](docs/operator-runbook.md) · [Actor](docs/actor-quick-start.md) · [Content](docs/content-import.md) · [Set](docs/set-setup.md) · [Backup and restore](docs/backup-restore.md) · [Rollback](docs/rollback.md) · [Traceability](docs/requirements-traceability.md)
