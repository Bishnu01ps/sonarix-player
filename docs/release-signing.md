# Android Build & Release Signing

## Prerequisites
- Android Studio Ladybug+ (JDK 17)
- Android SDK Platform 35, Build-Tools 35.0.0
- Android NDK `27.2.12479018` and CMake `3.22.1`

## Build Commands
```bash
cd android
./gradlew verifyNoDatabaseDependencies
./gradlew :app:assembleDebug
```
For release builds:
```bash
./gradlew verifyNoDatabaseDependencies :app:assembleRelease -PSONARIX_API_BASE_URL=https://your-domain.example
```

## Signing Key Backup & Recovery
- Generate a dedicated release keystore privately (`keytool -genkeypair -v -keystore release.jks -alias sonarix -keyalg RSA -keysize 4096 -validity 10000`).
- Record its SHA-256 certificate fingerprint in `EXPECTED_SIGNER_SHA256`.
- Store at least two encrypted offline backups of the keystore and passwords. Never commit `*.jks`, `*.keystore`, or `signing.properties`.
- GitHub Actions uses `ANDROID_KEYSTORE_BASE64` inside the protected `android-release` environment; pull requests never receive signing secrets.
