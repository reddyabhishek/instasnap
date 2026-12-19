# InstaSnap

Private film-prop social app with native Android, React administration, Fastify, PostgreSQL, persistent original media and a cue worker. The local stack and signed Android builds have been exercised on an Android 17 emulator. Physical camera, LAN and timing qualification remain open. Read [acceptance results](docs/acceptance-results.md) and [limitations](docs/known-limitations.md) before use. No production accounts or footage are supplied.

## First run on the Mac

Use Terminal in the project folder. The setup script installs local Homebrew dependencies, npm packages, Playwright Chromium, Docker Desktop and Android command-line tools. Review the licences yourself. Finish Docker Desktop’s setup and wait for the engine to start.

```sh
cd ~/Documents/InstaSnap
bash scripts/mac-setup
export PATH="/opt/homebrew/opt/node@24/bin:$PATH"
bash scripts/verify localhost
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
bash scripts/android release
bash scripts/device install
```

Successful release builds produce apps/android/app/build/outputs/apk/set/release/app-set-release.apk and apps/android/app/build/outputs/apk/cloud/release/app-cloud-release.apk. Check artifacts/version.json and apksigner output before distributing. Local APKs are excluded from source. Keep the PKCS12 and password files in .private/signing private and back them up separately in protected storage. Never publish them with an APK.

## Repository and deployment

The public source target is [reddyabhishek/instasnap](https://github.com/reddyabhishek/instasnap). Local film documents including docs/PRD.md, private keys, databases, media, environments and rehearsal screenshots stay excluded. For the original workspace with artifacts/instasnap.bundle, bash scripts/repository push attaches the reviewed history, checks the owner, origin and public visibility, and uses a normal fast-forward push. It stops if remote history differs. A normal clone uses standard Git.

The separately supplied InstaSnap_Codex_Deployment_Prompt.md is the entry point for a later, authorised deployment. Read it before using infra. No cloud service has been created. Terraform is a partial skeleton requiring existing network, instance role and AMI inputs. The SSM hook in infra/deploy.sh only works after host setup. Keep Actions signing environments restricted to trusted main-branch commits and approved maintainers. Never store production secrets in PR workflows.

## Guides

[Architecture](docs/architecture.md) · [API](docs/api.md) · [Operator](docs/operator-runbook.md) · [Actor](docs/actor-quick-start.md) · [Content](docs/content-import.md) · [Set](docs/set-setup.md) · [Backup and restore](docs/backup-restore.md) · [Rollback](docs/rollback.md) · [Traceability](docs/requirements-traceability.md)
