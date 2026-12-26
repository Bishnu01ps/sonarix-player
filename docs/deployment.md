# Backup, Restore, Deployment & Troubleshooting

## Docker Production Deployment
1. Copy `.env.example` to `.env` and populate private values (see [admin-init.md](admin-init.md)).
2. Update your domain in `deployment/Caddyfile`.
3. Run:
   ```bash
   cd deployment
   docker compose up -d --build
   ```
4. Verify: `curl https://your-domain.example/api/v1/health` returns `"databaseFree": true`.

## Backup & Restore
- Every published revision writes an immutable snapshot under `Config/revisions/<NNNNNN>/` and a recovery archive under `Backups/revision-<NNNNNN>.json`.
- To roll back, use **Synchronization → Restore to New Higher Revision** in the dashboard (or `POST /api/v1/admin/backups/<rev>/restore`). Rollback publishes a brand-new higher revision so offline clients converge safely.
- Archive server-private operational state regularly using `deployment/scripts/backup-state.sh`.

## Troubleshooting
- **409 Revision Conflict**: Another tab published first. Reload, review changes, and publish again.
- **401 on Download**: Device token expired or was revoked. Re-register or approve the device in the dashboard.
- **Bluetooth Latency**: Bluetooth introduces 100–250 ms codec latency; use wired headphones or a USB audio interface for beat-matching under 20 ms target hardware latency.
