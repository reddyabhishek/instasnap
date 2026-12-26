# InstaSnap 4.0 crew guide

The control centre, worker and phone use API 1. Database schema 2 adds tables and nullable or defaulted columns. Keep the previous APK installed until the crew has a signed upgrade with a higher version code. A legacy device can still use its pairing but cannot receive a live queue.

## Five minutes before a shot

1. Open Profiles. Set Posts to Fixed and enter 328. Check the actual grid. In Bot profiles, choose a verified sender. Manage packs still opens existing Director material.
2. In Content choose a prepared photo, select Post as, review the 45 comments and choose the feed. Save. Add an authored comment from a real profile. The feed choice appends an entry to a new revision.
3. Open Messages and select the viewpoint. A new inbox previews 18 conversations. Prepare inbox saves them. Start empty archives visible chats. Refill is deliberate. Pick a contact and write as either speaker. Add to history is silent. Queue incoming message opens a draft.
4. In Devices choose an actor and a phone name. Record the temporary PIN before issuing it. Enter it once on the clean phone within five minutes. For a set build, configure SET_HOST and the matching set CA before signing. Open Crew privately and set the separate local crew PIN before handoff. Allow notifications, start receiving while the app is visible and send a test. Open the test card, or end the test in Notifications.
5. In Notifications select the actor and assigned phone. Add a message, follow and like on an actor post. Generate multiple, review, append and save. Validate and Play. Check the Android shade, expand the group, use Follow back and open the message. Reset and replay the same timing. End rehearsal and stop receiving.

The session uses Android's user-started special-use foreground service and a private authenticated connection. It ends within one hour. Keep the ongoing indicator visible. No push provider is needed. The old push and wall controls are separate. Never rely on sound, wake or heads-up behaviour. Check permission, the Live notifications channel, focus mode, battery restrictions, clock and network on the exact handset. Do not record until tested with the intended lock-screen privacy settings.

## Recovery during playback

A saved revision contains sender references, text, timing and a seed. Play pins the schedule. Stop leaves the performed state available. Reset removes staged queue changes. End closes playback without terminating a parent filming take. Only an assigned phone can claim the current event. The service records a local attempt before posting. Unknown delivery pauses the run. Check the phone, reset and replay instead of forcing another delivery. A paused connection may need a new receiving session. A stale notification cannot operate on the next run. The phone clock and server clock can differ. An active card is evidence of an OS record, not an actor interaction.

## Project access

Use Project → Access to confirm your current password before sensitive operations. A trusted private browser can use a separate four-digit PIN for up to 30 days. Lock ends the session. Sign out also forgets this browser. After five failures sign in with the full password. The owner can issue a one-use setup secret lasting 15 minutes. Deliver it privately to the intended administrator. Never paste a password, grant or recovery secret in an issue, URL or workflow log.

For a sole owner who cannot sign in, use an authenticated maintenance session on the existing host. Verify that the authority is idle and the backup is usable. Run the following in Bash using the same Compose project, env file and release directory as activation. Use a private interactive terminal with tracing disabled. The password goes to standard input only.

```bash
set +x
cd /opt/instasnap
export SHOOT_HOST="$(cat hostname)" APP_IMAGE="instasnap:$(cat current/revision)"
read -rs -p 'New owner password (12 or more characters) ' replacement
printf '\n'
printf '%s' "$replacement" | docker compose -p instasnap-shoot --env-file db.env -f current/compose.yaml exec -T api node services/api/migrate.ts recover-owner OWNER_LOGIN
unset replacement
```

Replace OWNER_LOGIN with the existing login. This revokes sessions, trusted browsers and pending setup secrets. Verify a full login and secure the replacement in the approved vault. The bootstrap owner command cannot reset a password.

## Promotion and rollback

Use protected CI and the manual deploy operation on main. Verify live identity, package, signature, new code and checksums. Keep the host lock and check for active work before and after ingress closes. Require the pre-migration encrypted backup. The host runs the Director and live smoke transactions using connection-local tables before enabling native queues. A failure restores the preceding image. Do not open ingress while smoke tests are running.

For an operational rollback stop new enrollments, end rehearsals, verify the backup and retain the current database and media. Use the protected previous image only after checking its access compatibility. Older servers do not enforce new assignment and trust rules. Keep affected devices revoked and invalidate sessions before reopening to old clients. Prefer a forward fix when any new access rule is needed. Never replace newer recordings with a historical database. Rehearse restores under a different isolated project and verify checksums. A portable import carries content and reusable definitions. Rebind the phone before playback.

## Verification map

| Coverage | Automated evidence | Additional crew observation |
| --- | --- | --- |
| V4-01 to V4-04 | admin.spec.ts, queues.test.ts, Director revision smoke | Compare old and edited portraits, baseline totals and offline detours |
| V4-05 to V4-10 | live-smoke.ts, Director smoke, integration and media tests | Inspect generated text, pinned chats, replies and badge transitions |
| V4-11 to V4-12 | admin.spec.ts and queue contracts | Reorder, reroll and verify preview on the operator monitor |
| V4-13 to V4-16 | ReceiverTest, all catalogue routes, receipt and reset smoke | Expand real cards, check each destination and isolation on two devices |
| V4-17 to V4-21 | Schedule, claim, duplicate receipt, skip and stop tests | Capture monotonic attempt offsets, disconnection, locked use, redaction and audio |
| V4-22 to V4-27 | Disposable authority enrollment race, revocation, admin changes, recovery, CSRF and quick login tests | Repeat clean installation on both signed variants |
| V4-28 to V4-31 | Populated migration, scale, encrypted recovery, Playwright and Android instrumentation | Verify original media, old-client continuity and signed upgrade privately |
| V4-32 | Protected eligible check, manual deployment, activation and private live verification | Match the live revision, bundle and signed APK before crew distribution |

Use neutral fixtures for public checks. Keep filming evidence, recovery material and signed builds private.
