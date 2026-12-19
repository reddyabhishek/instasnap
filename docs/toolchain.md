# Toolchain check

On 19 December 2026 the workspace ran on macOS 26.5.2 arm64 with about 59 GiB free at intake. Git 2.50.1, Node 25.9.0, npm 11.12.1, JDK 25.0.2, Homebrew JDK 21, OpenSSL 3.6.2 and libpq client tools were present. GitHub CLI appeared during setup. A later Homebrew install added Node 24.24.0, PostgreSQL 17.12 and FFmpeg 9.1. Use export PATH="/opt/homebrew/opt/node@24/bin:$PATH" for interactive commands. The older Node 25 binary failed with a missing simdjson.33 library after the update. PostgreSQL initdb was denied shared memory by the managed shell. The shell could not resolve GitHub or npm. Homebrew and root Git metadata writes were denied. No developer ownership changes were made.

|Component|Selected version and compatibility source|
|---|---|
|Android|[Android 17 SDK 37](https://developer.android.com/about/versions/17/setup-sdk), min 29. [AGP 9.2.0](https://developer.android.com/build/releases/agp-9-2-0-release-notes), Gradle 9.4.1, build tools 36.0.0, JDK 17 minimum, built-in Kotlin 2.2.10. Local setup selects JDK 21.|
|Android libraries|[CameraX 1.6.2](https://developer.android.com/jetpack/androidx/releases/camera), [Media3 1.10.0](https://developer.android.com/jetpack/androidx/releases/media3), [WorkManager 2.10.5](https://developer.android.com/jetpack/androidx/releases/work). See the Gradle catalogue and app build script.|
|Web|[Node 24.24.0](https://nodejs.org/download/release/latest-v24.x/docs/api/typescript.html), npm 11.12.1, [Fastify 5](https://fastify.dev/docs/latest/Guides/Migration-Guide-V5/), [Vite 8](https://vite.dev/guide/), TypeScript 5.9.3. Exact direct dependencies in package.json.|
|Services|PostgreSQL 17.8 and Caddy 2.10.2 container tags. FFmpeg uses the Debian bookworm package. Its build and the transitive locks are unverified.|

These are selected build inputs. Registry resolution, Kotlin compilation and dependency audits require connected verification. Generate package-lock.json with npm install and Android locks with bash scripts/android release. Keep locks in version control. Before distribution rebuild with npm ci and review dependency audit results.
