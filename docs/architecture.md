# SONARIX Architecture Overview

SONARIX is a **100% database-free** open-source Android DJ console paired with **SONARIX PLAYER**, a self-hosted admin website and lightweight HTTPS API.

## Storage Boundaries (Zero Databases)

- **Google Drive (`drive.file` scope)**: Authorized audio files, artwork, sample banks, immutable revision JSON snapshots (`Config/revisions/000001/`), active manifest pointer (`Config/manifest.json`), and backups (`Backups/`).
- **Backend Server (`/data` persistent volume)**: Small server-private JSON state files (`auth-state.json`, `devices.json`, `drive-state.json`, `draft-state.json`, bounded `audit.jsonl`) written via temp-file + `fsync` + backup + atomic rename.
- **GitHub Releases**: Signed APK distribution and SHA-256 checksums. APK binaries are never duplicated inside Google Drive.
- **Android Client (`com.sonarix.player`)**: Downloaded media files in app-specific storage, local catalog & cue metadata as atomic JSON, preferences in file-backed Jetpack DataStore, credentials in Android Keystore AES-256-GCM vault, and in-memory search indexes. No Room, SQLite, or WorkManager.

## Real-Time Native Audio Architecture

- Google Oboe (AAudio with OpenSL ES fallback) driving stereo floating-point output.
- Two independent `Deck` processors feeding a shared sample clock, 3-band crossover EQ, resonant bipolar color filter, inertia/vinyl-brake/slip/scratch velocity tracking, 16-pad polyphonic `SamplerEngine`, `Mixer` curves, `EffectsChain`, soft-knee `Limiter`, and lock-free `LockFreeRingBuffer` recording tap.
- Zero heap allocations, blocking locks, file I/O, or logging inside `onAudioReady()`.
