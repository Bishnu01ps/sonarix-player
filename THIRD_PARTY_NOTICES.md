# Third-Party Notices & Open-Source Component Evaluation

SONARIX is released under the **Apache License 2.0**.

## Adopted / Evaluated Open-Source Components

| Component | Purpose | License | Status | Notes |
| --- | --- | --- | --- | --- |
| **Oboe** | Low-latency Android C++ audio output (AAudio + OpenSL ES fallback) | Apache-2.0 | Adopted (`android/native-engine`) | Primary hardware output layer. Zero allocations inside audio callback. |
| **Jetpack Compose / Material 3 / Hilt / DataStore** | Android UI, DI, file-backed preferences | Apache-2.0 | Adopted (`android/app`, `core/*`) | `DataStore` uses file-backed proto/preferences only (no SQLite/Room). |
| **Ktor / OkHttp** | Android HTTPS client with ETag & range transfers | Apache-2.0 | Adopted (`core/network`, `core/sync`) | Configured without embedded database cache plugins. |
| **Next.js App Router / React / TypeScript** | Admin website frontend | MIT / Apache-2.0 | Adopted (`website/`) | Server-rendered/static dashboard shell talking to `/api/v1`. |
| **Tailwind CSS / Lucide Icons / Zod / TanStack Query / React Hook Form** | Styling, icons, schema validation, async state, forms | MIT / ISC | Adopted (`website/`) | Aligned with matte graphite/cyan/blue/orange console design. |
| **Node.js `node:crypto` (Argon2id, AES-256-GCM, HMAC-SHA256, SHA-256)** | Admin password hashing, token signing, encryption, content verification | MIT (Node.js) | Adopted (`backend/`) | Built-in since Node.js 24+/26+; eliminates native C++ addon builds. |
| **KissFFT** | FFT for waveform frequency bands and onset/pitch analysis | BSD-3-Clause | Evaluated / Recommended | Compact C header library; preferred over GPL FFTW for Apache-2.0 compatibility. |
| **PFFFT** | SIMD-accelerated FFT for Android ARM64 | BSD-like | Evaluated / Optional | Fast drop-in alternative to KissFFT for heavy real-time spectral FX. |
| **SoundTouch** | Open-source WSOLA time-stretching & pitch shifting | LGPL-2.1 | Evaluated (dynamic link option) | Must be dynamically linked or replaced with permissive built-in WSOLA/phase-vocoder to avoid copyleft propagation. Our native engine currently ships a permissive Apache-2.0 WSOLA-compatible grain stretcher. |
| **Rubber Band Library** | High-quality phase-vocoder time stretch | GPL-2.0 / Commercial | **Rejected** | GPL-2.0 conflicts with permissive Apache-2.0 distribution without commercial license. |
| **aubio** | Beat/onset/pitch detection | GPL-3.0 | **Rejected** | GPL-3.0 copyleft; replaced by custom Apache-2.0 Kotlin/C++ spectral-flux onset tracker & autocorrelation BPM estimator. |
| **FFmpeg** | Broad codec decoding | LGPL-2.1+ / GPL | Optional future module | Android built-in `MediaCodec`/`MediaExtractor` covers MP3, AAC, M4A, FLAC, OGG, Opus, WAV cleanly without shipping GPL codecs. |
| **miniaudio** | Single-header cross-platform audio I/O & decoders | MIT-0 / Unlicense | Evaluated | Useful for desktop host DSP unit-test playback harnesses. |

## Rejected Persistence / Database Dependencies

Per the non-negotiable database-free architecture, the following are **explicitly prohibited and absent**:
- PostgreSQL, MySQL, MongoDB, Redis
- Prisma, Drizzle, TypeORM, Sequelize, Mongoose
- Supabase, Firebase Database, Firestore
- Room (`androidx.room:*`), SQLite (`android.database.sqlite.*`, `better-sqlite3`, `sqlite3`)
- WorkManager (`androidx.work:*` — transitively depends on Room/SQLite)

## Original Branding & Test Assets

- All icons, logos, console graphics, and brand marks are original SONARIX assets.
- All automated test audio signals are synthetically generated pure tones, impulses, and filtered noise; no copyrighted songs, samples, or artwork are included in this repository.
