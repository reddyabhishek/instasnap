# Acceptance results

## Connected run on 19 December 2026

The [connected test log](connected-tests.txt) records the Node suite. The earlier [offline log](test-evidence.txt) is retained. The checks below are partial evidence for their acceptance rows. They do not certify readiness for shooting.

* **Build and isolation** — `bash scripts/verify localhost` completed npm ci, type checking, Vite, 27 Node tests with no skips, Chromium on 11 admin managers at 768 and 1280 px, Gradle tests, lint, both debug variants, both release variants and signature verification. The primary Docker project was checked empty with its API, PostgreSQL, media and scheduler running. Only the separate rehearsal volumes contain fixtures.
* **AC01, AC04, AC06, AC32** — The Android 17 ARM64 emulator installed and opened both signed flavors. The set app paired over adb reverse and TLS, logged in, played a neutral test video and logged out. The device session count dropped to zero. A fresh cloud debug instrumentation run passed the Compose pairing-screen test. Home, reels, profile, search, inbox, dated thread and comments were captured at 360, 393 and 430 dp. The thread showed five separate outgoing messages. Sending a sixth from the emulator brought the database count to six. The home screen rendered 40 views, 5 likes and 1 comment. Ten consecutive resets on the paired emulator each restored the same counters, six-message history and Home route. Readiness returned in 2,438–2,512 ms including polling, with a 250 ms poll interval and cached media.
* **AC13–16, AC21–26** — The emulator acknowledged the manifest and epoch. Pause froze a wall run after 13 comments. Resume completed with 50 comments and 50 alerts. Reset required a new digest, returned the launch screen and cleared the run results. A separate run disconnected the rehearsal TLS proxy for over ten seconds. The device became stale, continued locally and reconciled to 50 comments and 50 alerts. The real PostgreSQL test terminated and restarted the scheduler after cue one and checked all three effects by ID.
* **Load sample** — One API 37 Google APIs ARM64 emulator, Pixel 7 profile, Mac arm64, Docker engine reporting 10 CPUs and 8,319,430,656 bytes RAM, loopback TLS via adb reverse. One wall transition followed by 999 comments spaced 100 ms apart after a 200 ms initial gap. PostgreSQL stored 1,000 events, 999 comments and 999 alerts. Handset telemetry reported 1,000 scheduled presentations. Server elapsed time minus due time measured p50 62 ms and p95 117 ms across 1,000 events. This measures scheduler dispatch, excluding database commit, actual display and audio. Physical timing remains pending.
* **AC27, AC30, AC31, AC37** — Real FFmpeg conversions and range downloads passed. An embedded PostgreSQL test rejected a corrupt bundle and a nonempty target, then imported into a second empty database and checked IDs, feed order, two takes, a source hash and idempotent retry. A separate Docker backup restored to isolated volumes. Checksums passed, including ready media versions. Five historical messages, one media asset, four takes and no sessions were present at the time of this restore. The restored database was stopped without removing its volumes.
* **Evidence on the original Mac** — See artifacts/android/demo.mp4, artifacts/android/*.png and artifacts/admin/*.png. Test recordings, screenshots, private logs and APKs are intentionally excluded from Git. Verify APK hashes against artifacts/version.json.

## Remaining acceptance procedures

The table retains the full procedures for repeatable sign-off. Physical-device rows are pending. Native push needs owner-configured Firebase. The previous release and AWS environment are unavailable.

|ID|Evidence or dependency|Remaining procedure and expected result|
|---|---|---|
|AC01|Emulator + integration|Install both signed variants separately. Pair and sign in, attempt admin sync as actor, then log out. Expect 403 and revoked session.|
|AC02|Core AC02|Use two profiles on two phones. Edit draft while watching a reel. Publish, then refresh both. Expect identical order only after publication.|
|AC03|Device|Open a thread and switch via Profile. Verify no previous messages, badges or links survive. Repeat while armed and expect switching blocked.|
|AC04|Core AC04|Configure 40 views, 5 likes and 1 comment. Reset ten times with playback. Check every screen remains exact.|
|AC05|Core AC05|Enter 2100000 views. Verify 2.1M Views and replace the label. Verify the numeric value remains unchanged.|
|AC06|Core AC06|Insert five dated outgoing messages then send one. Verify six distinct messages and no automatic reply.|
|AC07|Physical device|Record ten seconds with audio, trim both ends, Share, compare the original hash and play the shorter derivative with sound.|
|AC08|Physical device|Deny camera then mic, switch lenses and interrupt a recording. Verify recovery and no false successful upload.|
|AC09|Core AC09|Publish ten neutral images with mixed Odia, Hindi and emoji. Expand text and navigate tags, profiles and search results.|
|AC10|Core AC10|Toggle all edges twice, reply, share to two profiles and retry a request. Check one share, one DM per recipient and correct final edges.|
|AC11|Integration|Publish from Android while watching Content. Measure visibility time and verify Home stays unchanged.|
|AC12|Core AC12|Send as either participant, backdate a row and compare story time to audit time. Third profile must see neither thread.|
|AC13|Core AC13|Run 50 notifications at varied offsets. Compare each recipient, order and tap destination to the cue sheet.|
|AC14|Core AC14|Like as self, mention a reply recipient and trigger one queued comment. Expect zero self alerts and one alert per intended recipient.|
|AC15|Core AC15 + physical|Run 1000 events 100 ms apart. Capture p50 and p95 timing against scheduled monotonic times, count all effects and inspect latency under load.|
|AC16|Core AC16|Pause during an animation, resume and cancel before the final event. Verify no pending events and all earlier comments remain.|
|AC17|Physical device|Use Dark then Wall and navigate to a post with scripted growth. Verify clock, live comments, audio and final totals with push disabled.|
|AC18|Core AC18|Refresh Home twice with one matched cue. Expect one step. Refresh a different surface and expect no effect.|
|AC19|Core AC19|Bind first successful Share and publish twice. Verify only the first new ID receives the cue.|
|AC20|Physical devices|Prepare two devices, enable sound and haptic on the primary and compare to silent rehearsal. Check data totals match.|
|AC21|Core AC21|Stage changes in a thread, story, feed and counts. Reset and compare baseline state. Verify the archived original still plays.|
|AC22|Core AC22|Retry a reset with the same key. Compare run IDs and epochs. Submit an earlier epoch with another key and expect 409.|
|AC23|Core AC23|Remove an asset, revoke permission, exhaust space, change build or disconnect. Verify each preflight failure identifies the missing requirement.|
|AC24|Physical LAN|Unplug WAN only. Prepare and run a cached take, publish, reset and check no external dependency is required.|
|AC25|Physical LAN|Cut all Wi-Fi mid-run. Verify offline results and stale admin telemetry. Reconnect and inspect duplicates, late audio and stale queued actions.|
|AC26|Core AC26|Restart the scheduler after a committed cue and replay a job. Verify unique comments, metrics and messages in PostgreSQL.|
|AC27|Storage AC27|Interrupt after chunk zero. Retry with corruption then resume correctly. Verify one post and unchanged original checksum.|
|AC28|Physical device|Stop process after capture and during a run. Reopen and verify a draft or paused state without spontaneous audio or recording.|
|AC29|Core AC29|View a story twice, reply, check the viewer list and reset. Compare real expiry with a frozen clock.|
|AC30|Core AC30 + integration|Dry run a file containing an invalid final reference. Ensure no prior rows committed. Compare IDs and media hashes after a complete isolated restore.|
|AC31|Core AC31 + integration|Test a viewer mutation, another project token, revoked pairing, other user DM and attachment. Expect access denial throughout.|
|AC32|Emulator|Capture each view at 360, 393 and 430 dp, plus large text with the keyboard. Check no clipped controls or diagnostics during filming.|
|AC33|Physical device + Firebase|Grant then deny notification permission. Verify states, profile-safe destination and behaviour after force stop.|
|AC34|Physical device + Firebase|Send while backgrounded, record accepted, received, posted and opened separately. Do not infer display from acceptance.|
|AC35|Physical device|Browse for 30 minutes while monitoring memory, active decoders, dropped frames and ANRs. Expect one audible player and stable memory.|
|AC36|Five phones and three admins|Run under concurrent transcode. Measure mutation and cue latency across devices and report distributions and sample counts.|
|AC37|Isolated restore|Restore to new volumes. Verify file checksums, inspect historical conversations and rehearse a new take.|
|AC38|Device + previous release|Activate a previous compatible digest. Install a forward-versioned rollback using the same certificate and verify data.|
|AC39|Core empty boot + UI|Open each screen with no content, network errors, retries and loading. Verify recoverable states and no production fixtures.|
|AC40|Build and release|Run clean bootstrap, full tests, set release, rehearsal and restore. Review all open limitations before approving a release.|

For timing runs record handset model, Android build, CPU, memory, server CPU and RAM, router/network conditions, sample size, p50 and p95. Compare prepared cue error to ±150 ms, first frame to 300 ms, interactions to 100 ms, local propagation to 500 ms and cloud propagation to two seconds. No measurements are inferred from Node unit-test duration.
