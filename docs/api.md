# API 1

See [OpenAPI](../packages/contracts/openapi.json). Run migrations with DATABASE_URL set and npm run migrate. Run npm run api, npm run scheduler and npm run worker in separate processes from the project root. Set ORIGIN to the exact browser origin. npm run build first creates the static admin.

Every write needs X-InstaSnap set to 1. Use POST /api/v1/login with login and password for admin cookies. An actor first redeems a one-use code at /pair and includes the returned key at login. Use its access value as a bearer credential. Never log the response. POST /refresh rotates credentials and POST /logout revokes access.

Read /sync or /admin/sync for the current epoch and revision. POST /actions or /admin/actions with a unique Idempotency-Key, op and epoch. Admin edits pass expected_revision as returned by sync. Take controls include take (the run ID) and cmd. Retry with the same key and body. On 409 fetch a fresh snapshot and reconcile. WebSocket /events?after=SEQUENCE contains invalidations. Clients fetch authorised state on change. The admin channel contains audit metadata. No DM body is included in an invalidation.

Upload by sending op upload with size, video, sha (hex SHA-256) and optional options. PUT raw bytes in 8388608 byte chunks to /uploads/{id}/{zero-based part}, prefixed with /admin for staff writes. Send X-Epoch, X-Checksum (chunk SHA-256) and Idempotency-Key. GET /uploads/{id} lists accepted parts. POST op complete with id. Wait for ready before op publish with kind, assets, caption and tags. The source and play, poster, small and video fallback variants use GET /media/{id}/{variant}. Byte ranges use inclusive start and end. The owner export is metadata, distinct from the restorable backup.
