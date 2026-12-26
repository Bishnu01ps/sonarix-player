# Hosting SONARIX PLAYER on Render (Database-Free)

This repository includes a ready-to-deploy [`render.yaml`](../render.yaml) Blueprint that provisions:
1. **`sonarix-api`**: Node 24 LTS Docker API with a persistent 10 GB disk mounted at `/data` (no database!).
2. **`sonarix-website`**: Next.js 15 Docker admin dashboard with a built-in server-side `/api/v1/*` proxy to `sonarix-api`, keeping `HttpOnly` `SameSite=Strict` cookies first-party with zero CORS errors.

## Step 1: Generate Your Private Admin Credentials Locally
Run this privately on your computer (never commit the output):
```powershell
node backend/src/cli/initAdmin.ts
```
Save the printed `ADMIN_PASSWORD_HASH` value.

## Step 2: Deploy Blueprint on Render
1. Open [Render Dashboard](https://dashboard.render.com/) → **New** → **Blueprint**.
2. Connect GitHub repository: `Bishnu01ps/sonarix-player` (branch `main`).
3. Render detects `render.yaml` automatically and creates `sonarix-api` + `sonarix-website`.
4. When prompted for secret environment variables on `sonarix-api`:
   - `ADMIN_PASSWORD_HASH`: paste the `$argon2id$v=19$...` hash from Step 1.
   - `PUBLIC_API_BASE_URL`: set to your `sonarix-api` URL (e.g. `https://sonarix-api.onrender.com`).
   - `ADMIN_ORIGIN`: set to your `sonarix-website` URL (e.g. `https://sonarix-website.onrender.com`).
   - *(Optional for Google Drive)* Set `STORAGE_PROVIDER=gdrive`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI=https://<your-api-url>/api/v1/admin/drive/callback`.
5. Click **Apply**. Both services build and start automatically.

## Step 3: Verify Health
Open `https://<your-api-url>/api/v1/health` — it should return `"status": "ok"` and `"databaseFree": true`.
Open `https://<your-website-url>/login` and sign in with username `admin` and the password you chose in Step 1.

## Step 4: Download & Install the Android APK on Your Phone
Because this repository compiles the native C++ Oboe engine + Jetpack Compose app in GitHub Actions:
1. Open `https://github.com/Bishnu01ps/sonarix-player/actions`.
2. Select the latest **Build Installable Android APK** run.
3. Under **Artifacts**, download **`SONARIX-v1.0.0-debug-apk`** and extract `SONARIX-v1.0.0-debug.apk`.
4. Transfer to your Android phone and open it to install (allow "Install unknown apps" for your browser/files app when prompted).
5. To bake a custom Render API URL into the APK, click **Run workflow** on **Build Installable Android APK** and enter your `https://<your-api-url>`.
