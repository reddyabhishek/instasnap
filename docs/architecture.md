# Architecture

```mermaid
flowchart LR
 Android[Native actor app] -->|HTTPS| Gateway[Caddy on set]
 Browser[React admin] --> Gateway
 Gateway --> API[Fastify]
 API --> DB[(PostgreSQL)]
 API --> Store[(Private media)]
 Clock[Cue scheduler] --> DB
 Worker[FFmpeg] --> DB
 Worker --> Store
 Push[Optional FCM sender] --> DB
```

A database contains one production authority. Accounts, devices, sessions, assets, upload chunks, presets, take archives, idempotency results, delivery receipts and outbox entries are relational. The current social graph and display state are a JSONB aggregate in the project row. This departs from the PRD's fully relational schema. Profile logins link account IDs to stable IDs in the graph. A write locks the project row and commits domain changes, revision, audit envelope and replay result together. Storing and fetching the entire graph limits throughput. Measure before loading a large library.

Preparing a take stores the editing workspace and selects a cloned preset. Each reset archives its predecessor with a new epoch. Stop restores the editing workspace. Originals remain in the asset store. A 100 ms scheduler checks for due cues separately from FFmpeg. Timing and interpolation use offsets relative to the stored start time. The client aligns device elapsed time with server samples. Server time is wall-clock based and vulnerable to clock steps.

The API exposes state snapshots and authenticated invalidation events. Android and admin subscribe over WebSocket and fall back to polling. Media is fetched by asset ID and variant. Source and playback SHA-256 values are independent. A filesystem copy remains even if S3 mirroring is enabled. Set and cloud need distinct authorities and application IDs.
