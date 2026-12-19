# Local set

## Localhost and USB

This Mac uses a persistent project-local CA scoped to localhost in the set APK. Start with `bash scripts/start set localhost` and browse to [the admin](https://localhost:8443). Set up an owner once with `bash scripts/owner compose`. Use the trust procedure below if the browser does not yet trust the local CA. The API and proxy bind to loopback for this mode.

Select the phone explicitly with `export ANDROID_SERIAL=SERIAL` after checking `adb devices`. Run `bash scripts/device install` for the signed set build. Reapply `adb reverse tcp:8443 tcp:8443` after reconnecting USB, and pair to `https://localhost:8443`. The phone needs an active USB connection to reach the Mac in this mode.

## Reserved LAN host

Keep a protected archive of .private/tls before switching host. The certificate script refuses a mismatched host. Use a separate TLS directory for the new host and rebuild the set APK with the existing signing key.

Reserve a LAN IPv4 address for the laptop. Use the same address in the certificate, browser URL and phone pairing address. Ensure the router allows connected clients to reach TCP 443 on the host. Run bash scripts/start set SET_HOST with the reserved address. Check docker compose --env-file .private/env ps. Confirm /api/v1/ready responds over TLS before pairing.

Trust only the public .private/tls/ca.crt on the operator Mac after verifying its fingerprint with openssl x509 -in .private/tls/ca.crt -noout -fingerprint -sha256. Open Keychain Access, import into the login keychain, inspect the certificate, expand Trust and approve SSL for the verified set CA. Never transfer ca.key. A fresh set APK includes the public certificate scoped to this host. Changing it requires rebuilding and distributing the updated app. The cloud flavour trusts the system store alone.

Build with bash scripts/android release. Enable developer mode and USB debugging on the test handset. Approve the Mac on the handset. Run bash scripts/device check and bash scripts/device install. Open https://SET_HOST on the operator Mac. In Devices enter a label and generate a pairing code. On first launch enter that HTTPS origin, code and a new local PIN. A code expires in ten minutes after issue and is single use. Log in as the assigned profile.

Cache content and rehearse before disconnecting WAN. Keep Wi-Fi and the laptop on. Do not switch authorities during a take. Use an isolated restore for transfer and pair fresh devices. Stop the opposite authority before resuming work. Never use docker compose down -v on a working set.

## Optional push

Native push defaults off. Overview reports the setting. To prepare an authorized Firebase project use separate Android client configurations for com.instasnap.film and com.instasnap.film.set. Run `python3 scripts/firebase.py cloud /private/path/google-services.json` and the corresponding set command before private packaging. Never supply a server key to that tool. Configure the dedicated sender only on a trusted connected host using `.private/firebase-server.json` as a restricted Compose secret readable by the non-root worker. Start the push overlay outside a take with the verified APP_IMAGE, ORIGIN and SET_BIND, using `docker compose --env-file .private/env -f compose.yaml -f infra/push.yaml --profile set up -d --no-build`. Recheck the overlay after upgrades. Verify token renewal, logout, channel permissions, deep links and background, denied and force-stopped cases on a real phone. FCM acceptance cannot establish display or timing. In-app cues remain the filming path.
