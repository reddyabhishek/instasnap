# Set checklist

**Before call time**

- [ ] Reserve the laptop address on a private router. Check power, free space and the second crew disk. Allow at least four cores, 8 GB RAM, two bundle copies and processing space. Run `bash scripts/doctor`.
- [ ] Start the pinned server with `bash scripts/start set HOST` before locking the shoot. Verify HTTPS and the CA fingerprint, then sign in. Keep one authority. Disable WAN for rehearsal.
- [ ] Preview the checksum-verified import into an empty destination. Bind media, finish processing, check originals and playback. Pair the right phones and profiles. Confirm camera, mic, notifications, free space, volume, brightness and focus settings.
- [ ] Start backup monitoring. Run `touch .private/shoot.lock`. Select the preset, fill caches, confirm each device's epoch, readiness, clock, counters, media and route. Run a silent rehearsal and check timing on the real phones.

**Each take**

- [ ] Arm, start and observe. Stop and check the archive. Reset only for another pass. Check the new epoch, cache and queue before arming.
- [ ] If disconnected, remote stop cannot arrive. During playback hold two fingers for five seconds and confirm Stop on that phone. Stop the camera separately. Reconnect, reconcile outboxes, then reset and re-arm.

**Wrap**

- [ ] Stop and archive. Finish transfers, run `bash scripts/backup`, export the project and take bundles, copy to a second encrypted crew disk, verify both copies and the independent key backup. Leave the only originals intact.
- [ ] Confirm no active take with `bash scripts/release-status`. Remove the shoot lock only after wrap. Stop using `docker compose --env-file .private/env --profile set stop`. Retain volumes, signing material, CA and manifests.
