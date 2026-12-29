# API 1

See [OpenAPI](../packages/contracts/openapi.json). Run migrations with DATABASE_URL set and npm run migrate. Run npm run api, npm run scheduler and npm run worker in separate processes from the project root. Set ORIGIN to the exact browser origin. npm run build first creates the static admin.

Every write needs X-InstaSnap set to 1. Use POST /api/v1/login with login and password for admin cookies. An actor first redeems a one-use code at /pair and includes the returned key at login. Use its access value as a bearer credential. Never log the response. POST /refresh rotates credentials and POST /logout revokes access.

Read /sync or /admin/sync for the current epoch and revision. POST /actions or /admin/actions with a unique Idempotency-Key, op and epoch. Admin edits pass expected_revision as returned by sync. Take controls include take (the run ID) and cmd. Retry with the same key and body. On 409 fetch a fresh snapshot and reconcile. WebSocket /events?after=SEQUENCE contains invalidations. Clients fetch authorised state on change. The admin channel contains audit metadata. No DM body is included in an invalidation.

Upload by sending op upload with size, video, sha (hex SHA-256) and optional options. PUT raw bytes in 8388608 byte chunks to /uploads/{id}/{zero-based part}, prefixed with /admin for staff writes. Send X-Epoch, X-Checksum (chunk SHA-256) and Idempotency-Key. GET /uploads/{id} lists accepted parts. POST op complete with id. Wait for ready before op publish with kind, assets, caption and tags. The source and play, poster, small and video fallback variants use GET /media/{id}/{variant}. Byte ranges use inclusive start and end. The owner export is metadata, distinct from the restorable backup.

Owner-only GET /admin/bundle streams an uncompressed TAR with checksummed schema 2 metadata and all ready source and derivative files. An optional take query parameter limits the download to that archived take, its action history and its recordings. POST /admin/bundle accepts application/x-tar with an Idempotency-Key UUID and X-InstaSnap set to 1. Pass dry=1 first to verify without publishing. Use a fresh target for the actual restore. Access sessions, device credentials and profile passwords never transfer. A take-only archive is for review and cannot replace a project.

GET /admin/records/{table} accepts profiles, posts, comments, messages, alerts, edges or feeds. Pass the next token as after. Pages default to 30 and cap at 100. A concurrent change invalidates the revision-bound cursor with 409. For an edit conflict, the fields object describes differing current and proposed fields on the edited row where available.

Scene configurations use queue=true for finite standalone runs. A prepare or reset returns the epoch and run ID. The handset verifies the manifest files, then echoes the manifest digest and epoch on heartbeat. The server checks this acknowledgement before arming. A quiet rehearsal sets rehearsal=true on prepare. Use preview with the archived take ID to request promotion candidates and promote with selected entity IDs and title to create a separate baseline.

### Message history corrections

Use POST /api/v1/admin/actions with the normal operator session, revision and idempotency key. For op conversation, send viewer and the individual message id. Send deleteMessage true by itself to archive that single row for both participants, or send text and/or at to correct the row. The archive flag still archives the entire thread. End the take before editing. Saved at values are UTC epoch milliseconds, entered and shown in the project time zone. Corrections leave created unchanged. For a queued message, optional storyAt sets its story timestamp independently of the delivery offset. Omit it to use the playback clock.
