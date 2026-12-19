# Import and media

Use the Content file picker to upload JPEG, PNG, WebP, MP4 or MOV. Images are limited to 25 MiB and 50 MP. Videos are limited to 1 GiB and ten minutes. Supply trim in seconds before uploading long sources. Playback for posts and attachments is limited to 180 seconds and story clips to 60 seconds. Wait for Ready. Expand the asset reference to copy the immutable UUID. Retry interrupted uploads by choosing the same file with the same options.

Download UTF-8 headers in Imports and Exports. The first column is op. Valid values by file are profile, publish, comment, message, feed and scene. Arrays and objects in CSV use JSON encoded in a quoted field. Story at is Unix milliseconds. Use decimal strings for counts. For JSON use schema 1 and items as shown in [metadata.json](templates/metadata.json). See [schema](../packages/contracts/import.schema.json). Import profiles first and set their passwords separately in Profiles. Match later rows to existing stable project UUIDs. Never put passwords into import files.

Dry run first, correct every error and run Import. A metadata transaction rolls back on failure. Media is staged separately. The blank [scene groups](templates/scenes.json) are available inside Scenes and Takes.

## Move a project

Stop the take and complete all uploads. In Imports and Exports, use Download project with originals and derivatives. Protect the TAR as confidential crew material. The schema 2 archive contains a SHA-256 manifest checksum, JSON metadata, immutable media paths, scenes and archived take state. Preserve a full backup separately for restoring the same server with its accounts.

On a clean target with only a newly created owner, select the TAR, choose Verify archive, check the summary, then Restore project. The server rechecks file lengths, hashes and references before committing metadata. Allow sufficient staging space. The metadata limit is 256 MiB. A failed archive leaves the metadata unpublished. For a failed transfer, resend the complete TAR.

The destination keeps its own authority ID and admin login. Reissue actor passwords in Profiles. Pair phones again, load a copy of the desired preset and replace old device bindings. Confirm feed order and the opening frame, then rehearse before switching authority. Never run two active authorities for a production. Take-only downloads contain the take state and files uploaded in that take. They are review material and do not replace a project archive.
