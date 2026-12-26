# Self-Hosting & Google Drive OAuth Guide

## 1. Fork & Configure Google Drive OAuth 2.0
1. Create a Google Cloud project and enable the **Google Drive API**.
2. Create an OAuth 2.0 Web Client credential.
3. Add authorized redirect URI: `https://your-domain.example/api/v1/admin/drive/callback`.
4. Restrict requested scope to least-privilege `https://www.googleapis.com/auth/drive.file` so SONARIX can only access files it creates.
5. Set `STORAGE_PROVIDER=gdrive`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` privately on your server.
6. Sign in to the admin website → **Google Drive** → click **Connect Google Drive**.

## 2. Configure Your Own GitHub Releases Repository
1. Set `GITHUB_RELEASES_OWNER` and `GITHUB_RELEASES_REPO` in `.env`.
2. Add protected GitHub Actions environment `android-release` with `ANDROID_KEYSTORE_BASE64`, and set `EXPECTED_SIGNER_SHA256` on the server so APK verification rejects any mismatched signer.

## 3. Build an Android APK Pointing at Your Server
```bash
cd android
./gradlew verifyNoDatabaseDependencies :app:assembleRelease -PSONARIX_API_BASE_URL=https://your-domain.example
```
Your APK connects directly to your server with zero manual URL entry required by listeners.
