# Android installation attempt — 29 October 2026

The OPPO CPH2603 (F25 Pro 5G) is connected and authorized through ADB. No APK was installed.

Supabase migration completion was shown by the user in the SQL editor. The supplied project URL and public publishable key are configured in the ignored local `.env`; live authenticated privacy checks remain unverified.

The first native build found a known React Native 0.83 / Gradle 9 incompatibility in Foojay 0.5. `scripts/fix-gradle.cjs` upgrades that resolver to 1.0 on dependency installation. The editor module now inherits the root compile SDK and build-tools versions.

Local build attempts then used the installed NDK 28.2.13676358 and build tools 36.0.0, with temporary Gradle and CMake output folders under Documents/Codex/work to avoid Windows path limits. Native dependencies downloaded, resource processing and several Java/Kotlin tasks completed. Native compilation is not fully verified.

The current blocker is a reproducible stall during CMake's basic C compiler ABI test. Both bundled Ninja 1.10.2 and a workspace-only Ninja 1.13.1 stalled with no CPU activity or file changes. Builds were stopped rather than left running indefinitely. The development server was stopped as well.

The next options are to diagnose the local Windows toolchain outside this restricted executor, or use an Expo EAS cloud build after signing into an Expo account. `eas.json` already includes a preview APK profile. No cloud build or paid service was started.