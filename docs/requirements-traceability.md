# Requirement and test traceability

The authoritative contract is in the original workspace under docs/PRD.md. Code references below indicate implementation areas. They do not certify feature completion.

| Scope | Source paths | Checks |
|---|---|---|
| APP01, roles, identity | MainActivity.kt, Transport.kt, server.ts, db.ts | AC01, AC03, AC31 |
| APP02, FEED01 | Actor.kt, core.ts, main.tsx | AC02, AC11, AC35 |
| APP03–04 | Social.kt, Panels.kt, Actor.kt, core.ts | AC09, AC10, AC14 |
| APP05, media | Capture.kt, Transport.kt, MediaCache.kt, preparation.ts, media.ts, storage.ts, jobs.ts | AC07, AC08, AC19, AC27, AC28 |
| APP06–08 | Social.kt, Projection.kt, MainActivity.kt, push.ts | AC06, AC12–14, AC29, AC33–34 |
| ADM01–04 | apps/admin/main.tsx, actions.ts, server.ts | AC02, AC09–12, AC23 |
| ADM05–06, counters, clock, cues | studio.tsx, takes.ts, clock.ts, Projection.kt, promotion.ts | AC04–05, AC13–26 |
| ADM07, import and recovery | actions.ts, portable.ts, client.ts, scripts/backup, scripts/restore | AC30, AC37 |
| API, privacy and deployment | packages/contracts, migrations/001.sql, infra, scripts, .github | AC01, AC22, AC31, AC36–40 |
| Layout and Unicode | Actor.kt, Social.kt, style.css, visual-spec.md | AC09, AC32, AC39 |

Android sources are in apps/android/app/src/main/java/com/instasnap/film. Data functions are in packages/contracts. The API and workers are under services. [Acceptance results](acceptance-results.md) include the individual checks.

| Acceptance | Implementation | Evidence or required environment |
|---|---|---|
|AC01|MainActivity · server auth|Emulator + integration|
|AC02|core.feed · Actor|Core AC02|
|AC03|Transport · MainActivity|Device|
|AC04|takes.snapshot · core.metric|Core AC04|
|AC05|core.formatted · Actor|Core AC05|
|AC06|core.social · Social|Core AC06|
|AC07|Capture · jobs · media|Physical device|
|AC08|Capture · Panels|Physical device|
|AC09|Actor · Social · core|Core AC09|
|AC10|core.social · Panels|Core AC10|
|AC11|Transport · admin · server|Integration|
|AC12|actions · Inbox|Core AC12|
|AC13|takes.tick · studio|Core AC13|
|AC14|core.social · takes.tick|Core AC14|
|AC15|takes.tick · Projection|Core AC15 + physical|
|AC16|takes.control · clock|Core AC16|
|AC17|Projection · Comments|Physical device|
|AC18|Home · takes.trigger|Core AC18|
|AC19|actions.publish · takes.trigger|Core AC19|
|AC20|Projection|Physical devices|
|AC21|actions.archive · takes.snapshot|Core AC21|
|AC22|server.write · takes.replay|Core AC22|
|AC23|takes.ready · MainActivity|Core AC23|
|AC24|cert · compose · Transport|Physical LAN|
|AC25|Projection · Transfer|Physical LAN|
|AC26|clock · db · takes.tick|Real scheduler restart in integration.test.ts|
|AC27|storage · media · Transfer|Storage AC27|
|AC28|Capture · MainActivity|Physical device|
|AC29|Social.Story · core.visible|Core AC29|
|AC30|actions.import · portable|embedded.test.ts isolated round trip|
|AC31|server.auth · media|Core AC31 + integration|
|AC32|Actor · Social · Panels|Emulator|
|AC33|Push · server.delivery|Physical device + Firebase|
|AC34|worker/push · Push|Physical device + Firebase|
|AC35|Movie · Reels|Physical device|
|AC36|API · scheduler · jobs|Five phones and three admins|
|AC37|backup · restore|Isolated restore|
|AC38|rollback · signing-key|Device + previous release|
|AC39|main.tsx · Stage|Core empty boot + UI|
|AC40|scripts · workflows|Build and release|
