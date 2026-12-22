# Director presentation revision 2.1

## Verification map

|Checks|Exercise|
|---|---|
|V2-01, V2-02, V2-03, V2-04, V2-05|Bounded samples, deterministic packs, identity and message isolation|
|V2-06, V2-07, V2-08, V2-09|Activity routes, relationship state and duplicate protection|
|V2-10, V2-11, V2-12, V2-13|Inbox, virtual remainder, requests and threads|
|V2-14, V2-15, V2-16|Counter arithmetic, bindings and preflight|
|V2-17, V2-18, V2-19, V2-20, V2-21|Offline navigation, isolated preview, atomic cues and reset|
|V2-22, V2-23, V2-24, V2-25|Shared lists, Android visual review, text and device performance|
|V2-26, V2-27, V2-28, V2-29|Authentication, migration, regression suite and source review|
|V2-30, V2-31, V2-32|Protected release, recovery and handover|

## Five-minute rehearsal

1. In **Crowd**, give the pack a name and seed. Generate a preview, inspect the first page, exclude or lock people and save a new version. The initial 200 illustrations work offline. For photographic faces upload approved images and enter provenance. An imported CSV can use [the empty header](templates/director-people.csv).
2. In **Director Studio**, select the viewer, name the scene, choose Post and comments, a visible post, a paired primary device and your saved pack. Set the story date and opening frame. In Numbers choose fixed, enter 15000 under comments and select compact. A blank policy inherits. A baseline adds changes during the take. Custom labels override numeric formatting.
3. Under People and lists select comments and 60 rows. Generate once and enable Scroll comments. For exact copy import [comments CSV](templates/director-comments.csv) or paste approved lines. Expand the editor for pins, likes and replies. A parent ID points to one top-level row. Review the avatars and counts in Continuity.
4. In Messages and notifications select a source and follow, then Insert in history. For a live alert select Schedule and enter a time or manual trigger before adding it. Use Fire during playback for a manual cue. Set main to decrement, total 247 and capped at 99. Set requests to fixed, total 120, exact. Prepare 24 inbox rows. With all 24 in Primary, 223 unread conversations remain outside the list. Reading one changes 247 to 246. Use fixed to hold the headline.
5. Switch the opening screen to Activity to rehearse Follow back, then reset rehearsal. Return to the planned screen. Validate, publish and prepare the phone. Check the actual phone, cache status, version and permissions. Arm, start and fire cues. Reset starts another epoch with the pinned rows. Stop archives the take and restores the workspace. A disconnected device cannot receive a stop. Use the local two-finger hold for five seconds and confirm.

### Contract and deployment

Activation uses the same database and API version 1. Migration adds two tables for immutable JSON documents and reserved names. It neither seeds a pack nor edits legacy presets. Only scenes with a world UUID opt in. An owner may disable Director preparation outside a take. Older clients keep cue protocol 1 and cannot arm these scenes. During an update the existing deployment checks for an idle authority, backs it up and runs the release image against temporary PostgreSQL tables. The transaction rolls back before the gateway reopens. An activation failure uses the existing restore hook. For a later reversal use a checked forward deployment, retain the database and all originals, and rebuild the previous Android code at a higher version code with the same signer. Stop any active take before reversal. Do not prepare Director scenes with a legacy server.

The existing actions endpoints require the epoch and an idempotency key. Admin saves also use expected_revision. Admin operations include generateCrowd, savePack, retirePack, defaults, checkWorld, publishWorld and directorFlag. Read saved documents via GET /api/v1/admin/director/{kind}/{id} with kind pack or world. Crew JSON exports may contain confidential material and must stay private. The optional director array in portable bundles preserves immutable revisions. Retiring a pack hides it from selection while retaining pinned references.

The initial assigned actor sync carries a bounded world, with identities, comments, conversation templates and ordered lists. Subsequent syncs can pass world as the cached UUID and receive the current view without those templates. GET /api/v1/director/list takes world, epoch, list and optional after. List keys include comments, people, threads, alerts and entity/metric. Responses contain items and a finite next cursor. Actor operation perform accepts world, take, action and ref. Actions include follow, confirm, dismiss, open, read, all, accept, delete, send, commentLike and reply. Scripted operations belong only in admin cue patches. Actor and cue changes are archived on the take. The source graph, legacy count values and actual edges remain separately inspectable.

For structured editing, times are Unix milliseconds, counters are decimal strings and stored IDs are stable. Identity lists accept account UUIDs or namespaced crowd IDs. Use an entity ID followed by a slash and metric name for a counter or list. Appearance maps IDs to bio, verified, grid or publication time. Conversation messages accept text, out, at and optional asset or post ref. Set independent explicitly for a different snippet. A patch cue contains an array named patch. Available actions include keyframe with ref and policy, append with a post ref, reply with a comment ref, incoming with a thread ref, notify with a notification object, badge, follow, typing with an elapsed deadline, state and swap. Use the timeline editor to combine actions in one scheduled operation.

### Evidence boundaries

Run scripts/verify with the pinned toolchain, scripts/recovery-check with Docker and the connected Android test on an isolated emulator. The optional instrumentation argument captureWidth saves neutral review images in app-private storage. Check the release run, admin revision, protected manifest, signing certificate and download together. Emulator screens cannot qualify capture, audio, performance or timing on the filming device. The admin preview is an interaction model. Check the connected device before recording. Some advanced authoring uses structured JSON. Avoid untested offline branches and check staged interactions after reconnect.
