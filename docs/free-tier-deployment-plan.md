# Manual shoot release · 22 December 2026

Use **Build APK and deploy** from Actions on main. Only deploy builds a new version. The GitHub shoot environment permits main only, with manual dispatch and no additional reviewer. The protected branch requires eligible checks. Pull requests get no production secrets. Keep actions pinned to reviewed commits. Recheck action provenance and the dependency locks when upgrading. The shoot environment stores ANDROID_KEYSTORE_BASE64, ANDROID_KEY_PASSWORD, AWS_PROJECT, SHOOT_INSTANCE, SHOOT_ASSOCIATION and SHOOT_HOST. Never upload a release to the public repository. The owner login is separate from GitHub. Keep the signing identity, local Terraform state and backup identity on encrypted crew storage with a second offline copy.

## Small shoot scope

The selected Region is Mumbai. The Free plan and empty starting inventory were checked on 22 December via STS, Free Tier, EC2, S3 and Price List. The exact pool, expiry and project data are private in the operator assessment. Share the pool across the entire project. Gross values consume temporary credits. No upgrades or uncovered spending are authorized.

|Service|First 30 days, USD before credits|Stop action|
|---|---|---|
|EC2 t3.small Linux, standard CPU credits, PostgreSQL on host|120 hours × 0.0224|Stop after shooting|
|Encrypted gp3|30 GB × 0.0912|Retained on stop|
|Elastic IPv4|720 h × 0.005|Retained on stop|
|Private versioned S3, encrypted recovery points and release transport|8 GB × 0.025 plus 10k writes × 0.000005 and 10k reads × 0.0000004|Export and verify originals before cleanup|
|Outbound transfer|Use the remaining shared free allowance first, then 0.1093/GB modeled|Minimize external streaming|
|Local logs, standard GitHub public-repo runners, IAM OIDC and standard Systems Manager commands|No paid runner, NAT gateway, managed database, registry or log ingestion|Rotate logs, retain neutral CI artifacts one day|

Use scripts/cost-model.py. At 120 hours the estimate is $9.28 against shared credits before excess transfer. This is a forecast. Storage includes versions and transient bundles. The app limits new original assets to 2 GiB and checks disk headroom. Export to local storage before reaching that limit. The original heavy workload below still requires the local set. Cloud and local data are separate. Staging uses isolated Compose in CI. Physical phone and recovery time objectives require a crew rehearsal.

The host checks disk, backup freshness, readiness and media queues every five minutes, sending at most one SNS alert per hour. Confirm the email subscription separately. At 720 alerts per month this fits the initial 1,000 included email deliveries if no other usage consumes the allowance. A stopped or unreachable host cannot notify. Systems Manager maintains the age tool. When direct delivery is unavailable, the deployment role can activate only the fixed association. The host accepts a recent single-use request and reports the terminal result and revision back through the private bucket.

## Operation and recovery

Use one operator for Terraform and one protected workflow for production. Reassess by January 21, 2027, and before each shoot. Block new builds and resumes below $25 or 30 days of Free coverage. The AWS budget is delayed and cannot enforce this limit. Never upgrade. Before losing coverage, export the project and each take to crew storage, download the backups, verify a separate restore and stop. After operator authorization, remove retained volumes, all bucket versions, IP and deployment infrastructure. Stopping alone leaves storage and IPv4 usage.

The server refuses deploy or stop with an active take, pending processing or /opt/instasnap/shoot.lock. Release the manual lock only after stopping and recording the operator and reason. Each deploy checks the bundle, image ID, TLS, API and worker health. Keep schema 1 backward compatible. On activation failure the host attempts to restart the previous release. To revert code, revert the source via a checked PR and redeploy with a higher version code. Never uninstall to downgrade.

The host encrypts database and media with age before updates and shutdown, hourly while running and after completed takes on the next minute check. Each complete backups/ recovery point ends with index.json.age. Decrypt offline with the private backup identity, check the version and SHA-256 for every referenced object, restore the dump into an isolated PostgreSQL 17 database, and recreate the media tree from the index. Keep 7 daily and 4 weekly points on crew storage. No automated deletion of backup objects. Monitor usage and verify archives while connected. Release transport expires separately after two days plus noncurrent version expiry.

---

## Historical capacity assessment for the larger workload

### InstaSnap deployment decision · 19 December 2026

**Local only.** Approved incremental AWS workload, usage value, credits consumed and out-of-pocket spend are all zero. No cloud hostname is live. Do not point DNS at the laptop. One included, email-only AWS budget monitors net monthly actual cost above zero. No actions or reports are enabled. The exact balance, plan expiry, resource counts, billing destination and identity evidence are restricted to the operator's .private/assessment directory. The project number returned by STS matched the plan. No existing host qualified for reuse.

## Capacity and cost test

Run `python3 scripts/cost-model.py` for the calculation. The 30-day window starts December 19 UTC and ends January 18, 2027 exclusive. The table models a stress case, not an offer or a Terraform input. Prices are gross USD at the first relevant paid rate. The AWS Price List API supplied Mumbai rates on December 19. Monthly storage is conservatively treated as a full month. The local filesystem remains populated even with the current S3 adapter. This matters for both disk cost and recovery.

|Service or resource|Offer or credit|Evidence · 2026-12-19|Region|Total allowance|Current shared use|Spendable headroom|30-day scenario → approved|Expiry|Standard USD rate|Fallback|
|---|---|---|---|---|---|---|---|---|---|---|
|Linux EC2 incl PostgreSQL, API, admin and workers|Eligible type, shared credit|Plan + DescribeInstanceTypes|ap-south-1|Private pool|Private inventory|0|m7i-flex.large 720 h → 0|Plan or depletion|0.10075/h|Compose|
|EBS gp3|Shared pool|DescribeVolumes + price|ap-south-1|Private|Private|0|20 root + 100 source + 50 derivative + 20 scratch GB → 0|Same|0.0912/GB-month|Crew disk|
|EBS snapshots|No allocation|DescribeSnapshots|ap-south-1|Private|Private|0|0|Same|0.05/GB-month|Encrypted exports|
|IPv4|Shared pool|DescribeAddresses + price|ap-south-1|Private|Private|0|720 h → 0|Same|0.005/h|LAN only|
|S3 Standard|Shared pool|ListBuckets + price|ap-south-1|Private|Private|0|100 original + 50 derivative + 10 prior versions + 5 failed/multipart GB → 0|Same|0.025/GB-month|Keep originals locally|
|S3 PUT/LIST and GET|Coverage unconfirmed|Price + Free Tier usage|ap-south-1|Private|Unknown|0|20,000 and 200,000 → 0|Same|0.005 and 0.0004 per 1,000|Local file adapter|
|Internet transfer|[Pooled allowance](https://aws.amazon.com/ec2/pricing/on-demand/)|Published terms + price|Shared|100 GB/month|Unknown|0|Five 100 GB downloads → 0|Monthly reset|0.1093/GB|Local Wi-Fi|
|Private ECR|Shared pool|DescribeRepositories + price|ap-south-1|Private|Private|0|3 GB-month → 0|Plan or depletion|0.10/GB-month|Local image IDs|
|Logs, metrics, monitoring|No remote ingestion or detailed metrics|DescribeLogGroups, AWS Budgets|Mumbai + global logs|No allocation|Private|0|0 custom metrics and log bytes|None relied on|0.67/GB ingestion, email budget free|Rotated Docker logs and watch|
|Secrets, keys, state, DNS and TLS|No hosted service selected|ListSecrets, ListHostedZones|Local|0|0 new|0|0 cloud keys, secrets, API requests, zones or certificates|Local certificate dates|0 local|Restricted crew host|
|Backup, staging, replication|No AWS allocation|Local restore test|Local|Crew capacity|Check before shoot|0 cloud|7 daily + 4 weekly, no cloud copies|Retain through review|0 AWS|Second crew disk|
|CI and downloads|[Public standard runners](https://docs.github.com/en/billing/concepts/product-billing/github-actions)|Actions API|GitHub|Included standard Linux|Checked separately|No paid usage|One run per PR update/main push, weekly fixture, one-day neutral evidence|Per run|0 standard runner|Local signing and distribution|

The gross stress case is **$152.72**, including $54.65 of transfer. With all shared internet allowances unused, evenly enough split to use both months, the estimate falls to **$130.86**. This exceeds the verified pool even before reserves. No credit or tax offset is assumed. One month of pooled transfer would give $141.79. Same storage and the most favorable transfer assumption with a t3.small give $74.45. That 2 GiB host has no verified capacity for concurrent services with a media worker allowed 1,500 MB. A local transcode handoff, cloud import limits and client load test would be needed before selecting it. No service has a tested nonzero cloud quota. Unexpected public requests and repeat downloads remain unbounded. The advertised library size alone does not predict network use.

The selected Region and project plan were checked with the project console, configuration, STS and Free Tier APIs. Empty usage data cannot establish unused benefits. The signed-in AWS Settings Billing tab did not expose grant-level terms during assessment. The [supported service list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html) and [eligible instance list](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html) establish availability, not individual entitlement. [Free plan terms](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html) stop access on expiry or credit exhaustion, whichever comes first. No upgrade. [Budget messages can lag](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html). Check AWS Settings → Billing and View all projects → Overview → Additional Info → Region before any new assessment.

## Operating boundary

* Cloud uploads, object bytes, API requests and downloads are capped at zero by keeping the stack absent. No OIDC, cloud credentials, public artifacts, remote state, load balancer, NAT, second stack, cross-Region traffic or paid DNS. Terraform has no enabled application resources. Only validate offline. Never apply this template over existing state.
* Before any later deployment, refresh shared balances and expiry, reserve capacity for other workloads, qualify storage and concurrency, and set server-enforced cumulative quotas including retries, stale versions and remnants. Verify any TLS route, role isolation, IMDSv2, restricted HTTPS ingress, standard CPU credits on burstable hosts, version-aware backups, dedicated migrations, and terminal deployment checks. Use a single writer and encrypted state backup. A source change and fresh review are needed.
* No cloud start or teardown is scheduled. For this window the latest possible cutover to local would be January 16 UTC or 48 hours before any earlier expiry, whichever comes first. Freeze uploads earlier on low headroom. Never interrupt a take. Export and verify two copies, restore in isolation, then reconcile disks, addresses, snapshots, registry, object versions, logs and remaining services before closing. A stopped VM can leave billable resources.
* The 100 GB target plus an illustrative 50 GB derivative set needs 320 GB with two copies and scratch. Eleven independent full restore points take around 1,650 GB before database, extra takes and headroom. Measure the real bundle and verify off-host copies. The current host does not qualify for the full library.

The release contract remains API 1 and schema 1. [Set instructions](set-setup.md), [backup and recovery](backup-restore.md), [rollback](rollback.md) and [open qualification work](known-limitations.md) apply.
