# Toolchain check

The connected build ran on macOS arm64 on 19 December 2026. Use Node 24 with the Homebrew PATH in the README. The SDK packages for this build are platforms;android-37.0 and system-images;android-37.0;google_apis;arm64-v8a. An Ubuntu CI runner only needs the platform and build tools to compile.

|Component|Selected version and compatibility source|
|---|---|
|Android|[Android 17 SDK 37](https://developer.android.com/about/versions/17/setup-sdk), min 29. [AGP 9.2.0](https://developer.android.com/build/releases/agp-9-2-0-release-notes), Gradle 9.4.1, build tools 36.0.0, JDK 17 minimum, built-in Kotlin 2.2.10. Local setup selects JDK 21.|
|Android libraries|[CameraX 1.6.2](https://developer.android.com/jetpack/androidx/releases/camera), [Media3 1.10.0](https://developer.android.com/jetpack/androidx/releases/media3), [WorkManager 2.10.5](https://developer.android.com/jetpack/androidx/releases/work). See the Gradle catalogue and app build script.|
|Web|[Node 24.24.0](https://nodejs.org/download/release/latest-v24.x/docs/api/typescript.html), npm 11.21.3 locally, [Fastify 5](https://fastify.dev/docs/latest/Guides/Migration-Guide-V5/), [Vite 8](https://vite.dev/guide/), TypeScript 5.9.3. Exact direct dependencies in package.json.|
|Services|PostgreSQL 17.8 and Caddy 2.10.2 container tags. FFmpeg uses the Debian bookworm package. The Docker build and separate media worker ran in the disposable rehearsal project.|

The project locks npm and Gradle dependencies. The Android 17 launch test uses Espresso 3.7.0. The earlier transitive 3.5.0 version failed during input initialization. The connected run used JDK 21 and verified each APK with apksigner.
