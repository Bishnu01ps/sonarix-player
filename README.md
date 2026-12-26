# SONARIX & SONARIX PLAYER

Open-source, **database-free** Android DJ console (`com.sonarix.player`) and self-hosted admin platform (**SONARIX PLAYER**).

## Key Highlights
- **Zero Databases**: No PostgreSQL, MongoDB, Prisma, Supabase, Firebase, Room, SQLite, or WorkManager anywhere. Enforced by `npm run verify:no-db` and Gradle `verifyNoDatabaseDependencies`.
- **Storage**: Google Drive (`drive.file` scope) or durable local files, atomic versioned JSON manifests, server-private encrypted tokens, GitHub Releases for signed APKs.
- **Offline-First Android App**: Opens local library immediately; checks server health, music updates, and APK updates asynchronously with separate dialogs.
- **Native C++17 Oboe Audio Engine**: Lock-free stereo float32 callback, two independent decks, 3-band EQ, bipolar filter, scratch/jog velocity, 16-pad polyphonic sampler, FX chain, soft-knee limiter, and lock-free recording tap.

## Quick Verification (Works With Node.js 22+ / 26+)
```bash
node deployment/scripts/verify-no-db.mjs
node --test shared/tests/schemas.test.ts
node --test backend/tests/backend.test.ts
node backend/src/cli/seedDemoFixtures.ts
```

## Hosting on Render & Installing the APK
- **One-Click Blueprint:** [`render.yaml`](render.yaml) deploys `sonarix-api` (Node 24 Docker + 10 GB persistent `/data` disk) and `sonarix-website` (Next.js 15 Docker with same-origin `/api/v1/*` proxy). See [Render Hosting Guide](docs/render-hosting.md).
- **Installable Android APK:** Built automatically on GitHub Actions by [build-apk.yml](.github/workflows/build-apk.yml) and downloadable under **Actions → Build Installable Android APK → Artifacts**.

## Documentation
- [Render Hosting & APK Download Guide](docs/render-hosting.md)
- [Architecture](docs/architecture.md)
- [Private Admin Init](docs/admin-init.md)
- [Self-Hosting & Google Drive OAuth](docs/self-hosting.md)
- [Android Build & Release Signing](docs/release-signing.md)
- [Docker Deployment, Backup & Troubleshooting](docs/deployment.md)
- [Security Policy](SECURITY.md)
- [OpenAPI Contract](shared/openapi/openapi-v1.yaml)
- [Third-Party Notices](THIRD_PARTY_NOTICES.md)
- [Project Status & Evidence](PROJECT_STATUS.md)

## License
Apache-2.0
