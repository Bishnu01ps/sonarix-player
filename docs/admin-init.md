# Private Administrator Setup & Password Rotation

1. Run the private setup CLI directly on your server host (reads hidden input with no terminal echo):
   ```powershell
   node backend/src/cli/initAdmin.ts
   ```
2. Copy the printed lines into your private `.env` file (never commit `.env` to Git):
   - `ADMIN_USERNAME=admin`
   - `ADMIN_PASSWORD_HASH=$argon2id$v=19$...`
   - `SESSION_SECRET=<64 hex chars>`
   - `TOKEN_ENCRYPTION_KEY=<64 hex chars>`
3. Optional 2FA: set `ADMIN_TOTP_SECRET` to a Base32 TOTP secret from your authenticator app.
4. **Password Rotation**: Re-run `initAdmin.ts`, update `ADMIN_PASSWORD_HASH` in `.env`, restart the API, and trigger **Invalidate All Sessions** in the Security view (or `POST /api/v1/admin/sessions/invalidate-all`).
