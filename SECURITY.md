# Security Policy

## Reporting a Vulnerability
Please report security issues privately through GitHub Security Advisories on `Bishnu01ps/sonarix-player` rather than opening a public issue.

## Security Architecture
- **Database-Free**: Zero cloud or embedded database drivers, ORMs, Room, SQLite, or WorkManager.
- **Secrets Hygiene**: Real passwords, `.env`, OAuth tokens, and Android signing keystores (`*.jks`, `*.keystore`) are strictly gitignored and must never be committed.
- **Admin Authentication**: Native Argon2id password hashes (`crypto.argon2Sync`), short-lived signed `HttpOnly` `SameSite=Strict` cookies, CSRF header enforcement, login rate limits, and optional RFC 6238 TOTP 2FA.
- **Google Drive Least Privilege**: Uses `https://www.googleapis.com/auth/drive.file` scope with AES-256-GCM encrypted refresh tokens stored server-side.
