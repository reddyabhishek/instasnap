# Rollback

Stop the take and export originals. Save a verified backup, image digest, API and schema versions, APK checksum and signing certificate fingerprint. Retain the previous image locally. Only revert an image against a compatible schema. Set APP_IMAGE to the exact prior digest and run docker compose --env-file .private/env up -d --no-build api media scheduler. Verify readiness and a rehearsal. For schema incompatibility restore to a separate project and validate first.

For Android retain the same application ID and certificate. Build the previous known-good source with a higher versionCode, sign with the same key and check apksigner verify --print-certs. Install with adb install -r. Do not uninstall or clear storage to bypass downgrade checks. Verify local drafts, paired access and audio playback before handing the device back.
