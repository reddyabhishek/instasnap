# Acceptance results

Local run on macOS arm64, Node 24.24.0 and FFmpeg 9.1, 19 December 2026. See [test log](test-evidence.txt). The executable offline checks cover in-process state transitions and filesystem behaviour. tests/media.test.ts exercised FFmpeg on generated MP4 and PNG originals, checked derivative codecs, duration, stripping, thumbnails and original SHA-256, and rejected a type mismatch. The scheduler restart test serializes state. It does not restart a PostgreSQL process. No emulator or handset evidence, performance distributions, deployment, screenshots or APK have been produced. No complete acceptance row has been signed off.

Run npm test for the isolated core and storage tests, bash scripts/verify for connected local integration and bash scripts/device check for device inventory. Use a disposable project with neutral colour bars and geometric images. Each row below specifies the remaining check. Core and Storage indicate passing subtests in tests/core.test.ts and tests/storage.test.ts. All other rows remain pending. Physical rows are **Pending device validation**. FCM and AWS validation require separate owner configuration and approval.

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
