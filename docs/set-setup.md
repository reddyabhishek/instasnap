# Local set

Reserve a LAN IPv4 address for the laptop. Use the same address in the certificate, browser URL and phone pairing address. Ensure the router allows connected clients to reach TCP 443 on the host. Run bash scripts/start set SET_HOST with the reserved address. Check docker compose --env-file .private/env ps. Confirm /api/v1/ready responds over TLS before pairing.

Trust only the public .private/tls/ca.crt on the operator Mac after verifying its fingerprint with openssl x509 -in .private/tls/ca.crt -noout -fingerprint -sha256. Open Keychain Access, import into the login keychain, inspect the certificate, expand Trust and approve SSL for the verified set CA. Never transfer ca.key. A fresh set APK includes the public certificate scoped to this host. Changing it requires rebuilding and distributing the updated app. The cloud flavour trusts the system store alone.

Build with bash scripts/android release. Enable developer mode and USB debugging on the test handset. Approve the Mac on the handset. Run bash scripts/device check and bash scripts/device install. Open https://SET_HOST on the operator Mac. In Devices enter a label and generate a pairing code. On first launch enter that HTTPS origin, code and a new local PIN. A code expires in ten minutes after issue and is single use. Log in as the assigned profile.

Cache content and rehearse before disconnecting WAN. Keep Wi-Fi and the laptop on. Do not switch authorities during a take. Use an isolated restore for transfer and pair fresh devices. Stop the opposite authority before resuming work. Never use docker compose down -v on a working set.
