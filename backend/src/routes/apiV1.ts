import type { IncomingMessage, ServerResponse } from "node:http";
import crypto from "node:crypto";
import { toCamelotKey, type CategoryRecord, type PlaylistRecord, type SampleBankRecord, type SongRecord } from "../../../shared/src/index.ts";
import type { AppConfig } from "../config.ts";
import { makeEtag } from "../crypto/tokens.ts";
import type { AuthService } from "../services/authService.ts";
import type { DeviceService } from "../services/deviceService.ts";
import { PublisherService, RevisionConflictError, ValidationError } from "../services/publisherService.ts";
import type { UploadService } from "../services/uploadService.ts";
import type { AuditService } from "../services/auditService.ts";
import type { SseService } from "../services/sseService.ts";
import type { GitHubReleaseService } from "../services/githubReleaseService.ts";
import type { StorageProvider } from "../storage/storageProvider.ts";
import { GoogleDriveStorageProvider } from "../storage/googleDriveProvider.ts";

export interface ApiDependencies {
  config: AppConfig;
  storage: StorageProvider;
  driveProvider: GoogleDriveStorageProvider;
  auth: AuthService;
  devices: DeviceService;
  publisher: PublisherService;
  uploads: UploadService;
  audit: AuditService;
  sse: SseService;
  github: GitHubReleaseService;
}

const ADMIN_COOKIE_NAME = "sonarix_admin_session";

function parseCookies(req: IncomingMessage): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

function getBearerToken(req: IncomingMessage): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith("Bearer ")) return null;
  return auth.slice(7).trim() || null;
}

function getClientIp(req: IncomingMessage): string {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) return xff.split(",")[0].trim();
  return req.socket.remoteAddress ?? "unknown";
}

function setSecurityHeaders(res: ServerResponse, config: AppConfig, req: IncomingMessage): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=()");
  const origin = req.headers.origin;
  if (origin && (origin === config.adminOrigin || (config.nodeEnv !== "production" && origin.startsWith("http://localhost:")))) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-CSRF-Token, Idempotency-Key, If-None-Match, Range, X-Upload-Offset");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown, extraHeaders: Record<string, string> = {}): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders
  });
  res.end(payload);
}

function sendWithEtag(req: IncomingMessage, res: ServerResponse, body: unknown): void {
  const payload = JSON.stringify(body);
  const etag = makeEtag(payload);
  if (req.headers["if-none-match"] === etag) {
    res.writeHead(304, { ETag: etag, "Cache-Control": "private, max-age=0, must-revalidate" });
    res.end();
    return;
  }
  res.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
    ETag: etag,
    "Cache-Control": "private, max-age=0, must-revalidate"
  });
  res.end(payload);
}

function sendError(res: ServerResponse, status: number, code: string, message: string, details?: unknown): void {
  sendJson(res, status, { error: { code, message, ...(details ? { details } : {}) } });
}

async function readRawBody(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += b.length;
    if (total > maxBytes) throw new Error("Payload too large");
    chunks.push(b);
  }
  return Buffer.concat(chunks);
}

async function readJsonBody<T = Record<string, unknown>>(req: IncomingMessage, maxBytes = 2 * 1024 * 1024): Promise<T> {
  const raw = await readRawBody(req, maxBytes);
  if (raw.length === 0) return {} as T;
  return JSON.parse(raw.toString("utf8")) as T;
}

export async function handleApiRequest(req: IncomingMessage, res: ServerResponse, deps: ApiDependencies): Promise<void> {
  setSecurityHeaders(res, deps.config, req);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const host = req.headers.host ?? "localhost";
  const url = new URL(req.url ?? "/", `http://${host}`);
  const pathname = url.pathname;
  const method = req.method ?? "GET";

  if (!pathname.startsWith("/api/v1")) {
    sendError(res, 404, "NOT_FOUND", "Endpoint not found. API is served under /api/v1.");
    return;
  }
  const route = pathname.slice("/api/v1".length) || "/";

  const requireAdmin = (checkCsrf: boolean) => {
    const cookies = parseCookies(req);
    const token = cookies[ADMIN_COOKIE_NAME] || null;
    const payload = deps.auth.verifyAdminToken(token);
    if (!payload) {
      sendError(res, 401, "UNAUTHORIZED", "Administrator authentication required.");
      return null;
    }
    if (checkCsrf && method !== "GET" && method !== "HEAD") {
      const csrfHeader = String(req.headers["x-csrf-token"] ?? "");
      if (!csrfHeader || !payload.csrf || csrfHeader !== payload.csrf) {
        sendError(res, 403, "CSRF_INVALID", "Missing or invalid CSRF token.");
        return null;
      }
    }
    return payload;
  };

  const requireDeviceOrAdmin = () => {
    const cookies = parseCookies(req);
    const adminPayload = deps.auth.verifyAdminToken(cookies[ADMIN_COOKIE_NAME]);
    if (adminPayload) return { kind: "admin" as const, id: adminPayload.sub };
    const bearer = getBearerToken(req);
    const device = deps.devices.verifyDeviceToken(bearer);
    if (device) return { kind: "device" as const, id: device.deviceId };
    sendError(res, 401, "UNAUTHORIZED", "Valid device or administrator credential required.");
    return null;
  };

  try {
    // === HEALTH ===
    if (method === "GET" && route === "/health") {
      const m = deps.publisher.getManifest();
      sendJson(res, 200, {
        status: "ok",
        service: "sonarix-player-api",
        version: "1.0.0",
        databaseFree: true,
        storageProvider: deps.storage.kind,
        driveConnected: deps.driveProvider.isConnected(),
        libraryRevision: m?.libraryRevision ?? 0,
        configRevision: m?.configRevision ?? 0,
        sseClients: deps.sse.getClientCount(),
        timestamp: new Date().toISOString()
      });
      return;
    }

    // === DEVICE AUTH & HEARTBEAT ===
    if (method === "POST" && route === "/devices/register") {
      const body = await readJsonBody<{
        deviceId: string;
        label?: string;
        appVersionName?: string;
        appVersionCode?: number;
        androidVersion?: string;
        deviceModel?: string;
        activationCode?: string;
      }>(req);
      const r = deps.devices.register(body);
      if (!r.ok) return sendError(res, 400, "REGISTRATION_REJECTED", r.error);
      deps.audit.record({ level: "info", category: "device", actor: body.deviceId, action: "device_registered", detail: { status: r.device.status } });
      sendJson(res, r.device.status === "active" ? 201 : 202, r);
      return;
    }
    if (method === "POST" && route === "/devices/activate") {
      const body = await readJsonBody<{ deviceId: string; activationCode: string }>(req);
      const r = deps.devices.activate(body.deviceId ?? "", body.activationCode ?? "");
      if (!r.ok) return sendError(res, 403, "ACTIVATION_FAILED", r.error);
      sendJson(res, 200, r);
      return;
    }
    if (method === "POST" && route === "/devices/refresh") {
      const bearer = getBearerToken(req);
      const r = deps.devices.refreshToken(bearer ?? "");
      if (!r.ok) return sendError(res, 401, "TOKEN_REVOKED", r.error);
      sendJson(res, 200, r);
      return;
    }
    if (method === "POST" && route === "/devices/heartbeat") {
      const caller = requireDeviceOrAdmin();
      if (!caller) return;
      if (caller.kind === "device") {
        const body = await readJsonBody<{ lastLibraryRevision?: number; lastConfigRevision?: number; appVersionCode?: number }>(req);
        deps.devices.heartbeat(caller.id, body);
      }
      sendJson(res, 200, { ok: true, serverTime: new Date().toISOString() });
      return;
    }

    // === PUBLIC APP METADATA (ETag-enabled, no secrets) ===
    const bundle = deps.publisher.getPublishedBundle();
    const manifest = deps.publisher.getManifest();

    if (method === "GET" && route === "/app/version") {
      return sendWithEtag(req, res, bundle.version);
    }
    if (method === "GET" && route === "/app/config") {
      return sendWithEtag(req, res, bundle.settings);
    }
    if (method === "GET" && route === "/app/releases/latest") {
      return sendWithEtag(req, res, {
        packageName: bundle.version.packageName,
        minimumSupportedVersionCode: bundle.version.minimumSupportedVersionCode,
        expectedSignerSha256: bundle.version.expectedSignerSha256 ?? null,
        channel: bundle.version.channel,
        latestRelease: bundle.version.latestRelease
      });
    }

    // === SYNC ===
    if (method === "GET" && route === "/sync/manifest") {
      if (!manifest) return sendError(res, 503, "NO_PUBLISHED_MANIFEST", "Library has not been published yet.");
      return sendWithEtag(req, res, manifest);
    }
    if (method === "GET" && route === "/sync/changes") {
      const sinceLib = Number(url.searchParams.get("sinceLibraryRevision") ?? 0);
      const sinceCfg = Number(url.searchParams.get("sinceConfigRevision") ?? 0);
      return sendJson(res, 200, deps.publisher.computeChangesSince(sinceLib, sinceCfg));
    }
    if (method === "POST" && route === "/sync/status") {
      const caller = requireDeviceOrAdmin();
      if (!caller) return;
      const body = await readJsonBody<{ libraryRevision: number; downloadedBytes: number; status: string; error?: string }>(req);
      if (caller.kind === "device") {
        deps.devices.recordSyncStatus(caller.id, {
          libraryRevision: Number(body.libraryRevision ?? 0),
          downloadedBytes: Number(body.downloadedBytes ?? 0),
          status: String(body.status ?? "ok"),
          error: body.error
        });
      }
      return sendJson(res, 200, { ok: true });
    }
    if (method === "GET" && route === "/sync/events") {
      deps.sse.addClient(res);
      return;
    }

    // === CATALOG READS ===
    if (method === "GET" && route === "/categories") {
      const visibleOnly = url.searchParams.get("includeHidden") !== "true";
      const cats = bundle.categories.categories
        .filter((c) => !c.archived && (!visibleOnly || c.visible))
        .sort((a, b) => a.order - b.order);
      return sendWithEtag(req, res, { ...bundle.categories, categories: cats });
    }
    if (method === "GET" && route === "/songs") {
      const categoryId = url.searchParams.get("categoryId");
      const q = (url.searchParams.get("q") ?? "").toLowerCase().trim();
      const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
      const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? 50)));
      let list = bundle.songs.songs.filter((s) => s.status === "published");
      if (categoryId) list = list.filter((s) => s.categoryIds.includes(categoryId));
      if (q) {
        list = list.filter(
          (s) => s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q) || (s.album ?? "").toLowerCase().includes(q)
        );
      }
      const total = list.length;
      const items = list.slice((page - 1) * limit, page * limit);
      return sendWithEtag(req, res, { revision: bundle.songs.revision, page, limit, total, songs: items });
    }
    const songDetailMatch = /^\/songs\/([a-zA-Z0-9_-]{3,64})$/.exec(route);
    if (method === "GET" && songDetailMatch) {
      const song = bundle.songs.songs.find((s) => s.id === songDetailMatch[1] && s.status === "published");
      if (!song) return sendError(res, 404, "SONG_NOT_FOUND", "Song not found.");
      return sendWithEtag(req, res, song);
    }
    const songDownloadMatch = /^\/songs\/([a-zA-Z0-9_-]{3,64})\/download$/.exec(route);
    if (method === "GET" && songDownloadMatch) {
      const caller = requireDeviceOrAdmin();
      if (!caller) return;
      const songId = songDownloadMatch[1];
      const song = bundle.songs.songs.find((s) => s.id === songId && s.status === "published");
      if (!song) return sendError(res, 404, "SONG_NOT_FOUND", "Song is not published or does not exist.");
      const storagePath = deps.publisher.getSongStoragePath(songId);
      if (!storagePath) return sendError(res, 404, "FILE_MISSING", "Audio asset not found in storage.");

      let range: { start?: number; end?: number } | undefined;
      const rangeHeader = req.headers.range;
      if (typeof rangeHeader === "string" && rangeHeader.startsWith("bytes=")) {
        const [startStr, endStr] = rangeHeader.slice(6).split("-");
        const start = startStr ? Number(startStr) : 0;
        const end = endStr ? Number(endStr) : undefined;
        if (!Number.isNaN(start)) range = { start, end: end !== undefined && !Number.isNaN(end) ? end : undefined };
      }
      const opened = await deps.storage.openObjectStream(storagePath, song.mimeType, range);
      if (!opened) return sendError(res, 404, "FILE_MISSING", "Stored audio file unavailable.");

      const commonHeaders: Record<string, string> = {
        "Content-Type": opened.mimeType,
        "Accept-Ranges": "bytes",
        "Content-Length": String(opened.contentLength),
        ETag: `"${song.sha256}"`,
        "X-Content-SHA256": song.sha256,
        "X-Content-Version": String(song.contentVersion),
        "Cache-Control": "private, max-age=86400"
      };
      if (rangeHeader && opened.totalSize > 0) {
        commonHeaders["Content-Range"] = `bytes ${opened.rangeStart}-${opened.rangeEnd}/${opened.totalSize}`;
        res.writeHead(206, commonHeaders);
      } else {
        res.writeHead(200, commonHeaders);
      }
      opened.stream.pipe(res);
      return;
    }

    if (method === "GET" && route === "/playlists") {
      return sendWithEtag(req, res, {
        ...bundle.playlists,
        playlists: bundle.playlists.playlists.filter((p) => p.visible).sort((a, b) => a.order - b.order)
      });
    }
    if (method === "GET" && route === "/samples") {
      return sendWithEtag(req, res, bundle.samples);
    }
    if (method === "GET" && route === "/announcements") {
      const now = Date.now();
      const active = bundle.settings.announcements.filter(
        (a) => a.active && (!a.expiresAt || Date.parse(a.expiresAt) > now)
      );
      return sendWithEtag(req, res, { announcements: active });
    }

    // === ADMIN AUTH ===
    if (method === "POST" && route === "/admin/login") {
      const body = await readJsonBody<{ username?: string; password?: string; totpCode?: string }>(req);
      const ip = getClientIp(req);
      const result = deps.auth.login(body.username ?? "", body.password ?? "", ip, body.totpCode);
      if (!result.ok) {
        deps.audit.record({ level: "warn", category: "auth", actor: body.username ?? "unknown", action: "login_failed", detail: { ip, status: result.status } });
        return sendError(res, result.status, "AUTH_FAILED", result.error);
      }
      const sameSite = process.env.COOKIE_SAMESITE === "None" ? "None" : process.env.COOKIE_SAMESITE === "Lax" ? "Lax" : "Strict";
      const secureFlag = deps.config.cookieSecure || sameSite === "None" ? "; Secure" : "";
      const cookie = `${ADMIN_COOKIE_NAME}=${encodeURIComponent(result.token)}; HttpOnly; SameSite=${sameSite}; Path=/api/v1; Max-Age=${result.expiresInSeconds}${secureFlag}`;
      deps.audit.record({ level: "info", category: "auth", actor: result.username, action: "login_success", detail: { ip } });
      return sendJson(res, 200, { username: result.username, csrfToken: result.csrfToken, expiresInSeconds: result.expiresInSeconds }, { "Set-Cookie": cookie });
    }

    if (method === "POST" && route === "/admin/logout") {
      const cookies = parseCookies(req);
      const token = cookies[ADMIN_COOKIE_NAME];
      const payload = deps.auth.verifyAdminToken(token);
      if (payload) {
        deps.auth.revokeSession(payload);
        deps.audit.record({ level: "info", category: "auth", actor: payload.sub, action: "logout" });
      }
      const sameSite = process.env.COOKIE_SAMESITE === "None" ? "None" : process.env.COOKIE_SAMESITE === "Lax" ? "Lax" : "Strict";
      const secureFlag = deps.config.cookieSecure || sameSite === "None" ? "; Secure" : "";
      const clear = `${ADMIN_COOKIE_NAME}=; HttpOnly; SameSite=${sameSite}; Path=/api/v1; Max-Age=0${secureFlag}`;
      return sendJson(res, 200, { ok: true }, { "Set-Cookie": clear });
    }

    // === GOOGLE DRIVE OAUTH CALLBACK (verified via single-use state token) ===
    if (method === "GET" && route === "/admin/drive/callback") {
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");
      if (!code || !state || !deps.auth.consumeOAuthState(state)) {
        return sendError(res, 400, "OAUTH_STATE_INVALID", "Invalid or expired OAuth state parameter.");
      }
      const connected = await deps.driveProvider.exchangeCodeAndConnect(code);
      deps.audit.record({ level: "info", category: "drive", actor: "oauth-callback", action: "drive_connected", detail: { email: connected.accountEmail } });
      return sendJson(res, 200, { connected: true, accountEmail: connected.accountEmail, rootFolderName: deps.config.googleDriveRootFolderName });
    }

    // === PROTECTED ADMIN ROUTES ===
    if (route.startsWith("/admin/")) {
      const admin = requireAdmin(method !== "GET");
      if (!admin) return;

      if (method === "GET" && route === "/admin/dashboard") {
        const draft = deps.publisher.getDraft();
        const quota = await deps.storage.getQuota().catch(() => null);
        const deviceMetrics = deps.devices.getMetrics();
        const publishedSongs = draft.songs.songs.filter((s) => s.status === "published");
        return sendJson(res, 200, {
          counts: {
            songsTotal: draft.songs.songs.length,
            songsPublished: publishedSongs.length,
            songsDraft: draft.songs.songs.filter((s) => s.status === "draft").length,
            categoriesActive: draft.categories.categories.filter((c) => !c.archived).length,
            playlists: draft.playlists.playlists.length,
            sampleBanks: draft.samples.banks.length
          },
          revisions: {
            libraryRevision: manifest?.libraryRevision ?? 0,
            configRevision: manifest?.configRevision ?? 0,
            publishedAt: manifest?.publishedAt ?? null
          },
          storage: quota,
          drive: {
            configured: deps.driveProvider.isConfigured(),
            connected: deps.driveProvider.isConnected()
          },
          release: {
            currentLatest: draft.version.latestRelease,
            minimumSupportedVersionCode: draft.version.minimumSupportedVersionCode,
            channel: draft.version.channel
          },
          devices: deviceMetrics,
          health: {
            status: "ok",
            databaseFree: true,
            sseClients: deps.sse.getClientCount(),
            twoFactorEnabled: deps.auth.isTwoFactorEnabled()
          },
          recentUploads: draft.songs.songs.slice(-5).reverse(),
          recentLogs: deps.audit.listRecent(20),
          csrfToken: admin.csrf
        });
      }

      if (method === "GET" && route === "/admin/drive/status") {
        const quota = await deps.storage.getQuota().catch(() => null);
        return sendJson(res, 200, {
          configured: deps.driveProvider.isConfigured(),
          connected: deps.driveProvider.isConnected(),
          activeProvider: deps.storage.kind,
          rootFolderName: deps.config.googleDriveRootFolderName,
          scope: "https://www.googleapis.com/auth/drive.file",
          quota
        });
      }
      if (method === "POST" && route === "/admin/drive/connect") {
        if (!deps.driveProvider.isConfigured()) {
          return sendError(res, 400, "DRIVE_NOT_CONFIGURED", "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in server environment.");
        }
        const state = deps.auth.issueOAuthState();
        return sendJson(res, 200, { authUrl: deps.driveProvider.buildAuthorizationUrl(state) });
      }
      if (method === "POST" && route === "/admin/drive/disconnect") {
        deps.driveProvider.disconnect();
        deps.audit.record({ level: "info", category: "drive", actor: admin.sub, action: "drive_disconnected" });
        return sendJson(res, 200, { disconnected: true, note: "Cloud files in Google Drive were left untouched." });
      }

      // === UPLOADS ===
      if (method === "POST" && route === "/admin/uploads") {
        const body = await readJsonBody<{
          fileName: string;
          totalSize: number;
          expectedSha256?: string;
          title?: string;
          artist?: string;
          album?: string;
          categoryIds?: string[];
          bpm?: number | null;
          musicalKey?: string | null;
          replaceSongId?: string | null;
        }>(req);
        const r = deps.uploads.initSession(body);
        if (!r.ok) return sendError(res, 400, "UPLOAD_INIT_FAILED", r.error);
        return sendJson(res, r.duplicateSongId ? 200 : 201, {
          uploadId: r.session.uploadId,
          receivedBytes: r.session.receivedBytes,
          totalSize: r.session.totalSize,
          duplicateSongId: r.duplicateSongId ?? null,
          status: r.session.status
        });
      }
      if (method === "POST" && route === "/admin/uploads/resume") {
        const uploadId = url.searchParams.get("uploadId") ?? "";
        const offset = Number(req.headers["x-upload-offset"] ?? url.searchParams.get("offset") ?? 0);
        const chunk = await readRawBody(req, Math.min(deps.config.maxUploadFileBytes, 32 * 1024 * 1024));
        const r = await deps.uploads.appendChunk(uploadId, offset, chunk, admin.sub);
        if (!r.ok) return sendError(res, r.status, "UPLOAD_CHUNK_FAILED", r.error);
        return sendJson(res, 200, r);
      }
      const uploadStatusMatch = /^\/admin\/uploads\/([a-zA-Z0-9_-]+)$/.exec(route);
      if (method === "GET" && uploadStatusMatch) {
        const s = deps.uploads.getSession(uploadStatusMatch[1]);
        if (!s) return sendError(res, 404, "UPLOAD_NOT_FOUND", "Upload session not found.");
        return sendJson(res, 200, s);
      }
      if (method === "DELETE" && uploadStatusMatch) {
        const ok = deps.uploads.cancelSession(uploadStatusMatch[1]);
        return sendJson(res, ok ? 200 : 404, { cancelled: ok });
      }

      // === SONGS CRUD ===
      if (method === "GET" && route === "/admin/songs") {
        const draft = deps.publisher.getDraft();
        return sendJson(res, 200, { revision: draft.songs.revision, publishedRevision: manifest?.libraryRevision ?? 0, songs: draft.songs.songs });
      }
      if (method === "POST" && route === "/admin/songs") {
        const body = await readJsonBody<Partial<SongRecord>>(req);
        const now = new Date().toISOString();
        const saved = await deps.publisher.mutateDraft((draft) => {
          const id = body.id || `song-${crypto.randomUUID().slice(0, 8)}`;
          const idx = draft.songs.songs.findIndex((s) => s.id === id);
          if (idx >= 0) {
            const updated: SongRecord = {
              ...draft.songs.songs[idx],
              ...body,
              id,
              camelotKey: body.musicalKey !== undefined ? toCamelotKey(body.musicalKey) : draft.songs.songs[idx].camelotKey,
              updatedAt: now
            };
            draft.songs.songs[idx] = updated;
            return updated;
          }
          const created: SongRecord = {
            id,
            title: body.title?.trim() || "Untitled Track",
            artist: body.artist?.trim() || "Unknown Artist",
            album: body.album,
            categoryIds: body.categoryIds?.length ? body.categoryIds : ["cat-edm-songs"],
            bpm: body.bpm ?? null,
            musicalKey: body.musicalKey ?? null,
            camelotKey: toCamelotKey(body.musicalKey),
            durationMs: body.durationMs ?? 0,
            format: body.format ?? "wav",
            mimeType: body.mimeType ?? "audio/wav",
            contentVersion: body.contentVersion ?? 1,
            size: body.size ?? 0,
            sha256: body.sha256 ?? "0".repeat(64),
            downloadEndpoint: `/api/v1/songs/${id}/download`,
            status: body.status ?? "draft",
            addedAt: now,
            updatedAt: now
          };
          draft.songs.songs.push(created);
          return created;
        });
        return sendJson(res, 201, saved);
      }
      const adminSongMatch = /^\/admin\/songs\/([a-zA-Z0-9_-]{3,64})$/.exec(route);
      if (adminSongMatch && (method === "PATCH" || method === "DELETE")) {
        const songId = adminSongMatch[1];
        if (method === "PATCH") {
          const patch = await readJsonBody<Partial<SongRecord>>(req);
          const updated = await deps.publisher.mutateDraft((draft) => {
            const target = draft.songs.songs.find((s) => s.id === songId);
            if (!target) return null;
            Object.assign(target, patch, {
              id: songId,
              camelotKey: patch.musicalKey !== undefined ? toCamelotKey(patch.musicalKey) : target.camelotKey,
              updatedAt: new Date().toISOString()
            });
            return target;
          });
          if (!updated) return sendError(res, 404, "SONG_NOT_FOUND", "Song not found.");
          return sendJson(res, 200, updated);
        }
        const permanent = url.searchParams.get("permanent") === "true";
        const confirm = url.searchParams.get("confirm") === "true";
        if (permanent && !confirm) {
          return sendError(res, 400, "CONFIRM_REQUIRED", "Permanent deletion requires confirm=true.");
        }
        const outcome = await deps.publisher.mutateDraft(async (draft) => {
          const idx = draft.songs.songs.findIndex((s) => s.id === songId);
          if (idx === -1) return "not_found" as const;
          if (!permanent) {
            draft.songs.songs[idx].status = "archived";
            draft.songs.songs[idx].updatedAt = new Date().toISOString();
            return "archived" as const;
          }
          const relPath = draft.songStoragePaths[songId];
          draft.songs.songs.splice(idx, 1);
          for (const pl of draft.playlists.playlists) {
            pl.songIds = pl.songIds.filter((id) => id !== songId);
          }
          const stillReferenced = Object.entries(draft.songStoragePaths).some(([k, v]) => k !== songId && v === relPath);
          if (relPath && !stillReferenced) {
            await deps.storage.deleteManagedObject(relPath);
          }
          delete draft.songStoragePaths[songId];
          return "deleted" as const;
        });
        if (outcome === "not_found") return sendError(res, 404, "SONG_NOT_FOUND", "Song not found.");
        deps.audit.record({ level: permanent ? "warn" : "info", category: "publish", actor: admin.sub, action: `song_${outcome}`, detail: { songId } });
        return sendJson(res, 200, { songId, outcome });
      }

      // === CATEGORIES CRUD ===
      if (method === "GET" && route === "/admin/categories") {
        const draft = deps.publisher.getDraft();
        return sendJson(res, 200, draft.categories);
      }
      if (method === "POST" && route === "/admin/categories") {
        const body = await readJsonBody<Partial<CategoryRecord>>(req);
        if (!body.name?.trim()) return sendError(res, 400, "INVALID_NAME", "Category name is required.");
        const now = new Date().toISOString();
        const saved = await deps.publisher.mutateDraft((draft) => {
          const id = body.id || `cat-${body.name!.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32)}-${crypto.randomUUID().slice(0, 4)}`;
          const existing = draft.categories.categories.find((c) => c.id === id);
          if (existing) {
            Object.assign(existing, body, { id, updatedAt: now });
            return existing;
          }
          const created: CategoryRecord = {
            id,
            name: body.name!.trim().slice(0, 120),
            parentId: body.parentId ?? null,
            description: body.description,
            color: body.color ?? "#00D4FF",
            icon: body.icon ?? "folder",
            artworkEndpoint: body.artworkEndpoint ?? null,
            order: body.order ?? draft.categories.categories.length + 1,
            visible: body.visible ?? true,
            archived: body.archived ?? false,
            isDefaultSeed: false,
            createdAt: now,
            updatedAt: now
          };
          draft.categories.categories.push(created);
          return created;
        });
        return sendJson(res, 201, saved);
      }
      const adminCatMatch = /^\/admin\/categories\/([a-zA-Z0-9_-]{3,64})$/.exec(route);
      if (adminCatMatch && (method === "PATCH" || method === "DELETE")) {
        const catId = adminCatMatch[1];
        if (method === "PATCH") {
          const patch = await readJsonBody<Partial<CategoryRecord>>(req);
          const updated = await deps.publisher.mutateDraft((draft) => {
            const cat = draft.categories.categories.find((c) => c.id === catId);
            if (!cat) return null;
            Object.assign(cat, patch, { id: catId, updatedAt: new Date().toISOString() });
            return cat;
          });
          if (!updated) return sendError(res, 404, "CATEGORY_NOT_FOUND", "Category not found.");
          return sendJson(res, 200, updated);
        }
        await deps.publisher.mutateDraft((draft) => {
          draft.categories.categories = draft.categories.categories.filter((c) => c.id !== catId);
          for (const s of draft.songs.songs) {
            s.categoryIds = s.categoryIds.filter((id) => id !== catId);
          }
        });
        return sendJson(res, 200, { deleted: true, id: catId });
      }

      // === PLAYLISTS & SAMPLES ===
      if (method === "GET" && route === "/admin/playlists") {
        return sendJson(res, 200, deps.publisher.getDraft().playlists);
      }
      if (method === "POST" && route === "/admin/playlists") {
        const body = await readJsonBody<Partial<PlaylistRecord>>(req);
        if (!body.name?.trim()) return sendError(res, 400, "INVALID_NAME", "Playlist name required.");
        const saved = await deps.publisher.mutateDraft((draft) => {
          const id = body.id || `pl-${crypto.randomUUID().slice(0, 8)}`;
          const existing = draft.playlists.playlists.find((p) => p.id === id);
          if (existing) {
            Object.assign(existing, body, { id, updatedAt: new Date().toISOString() });
            return existing;
          }
          const created: PlaylistRecord = {
            id,
            name: body.name!.trim(),
            description: body.description,
            color: body.color ?? "#1E90FF",
            songIds: body.songIds ?? [],
            order: body.order ?? draft.playlists.playlists.length + 1,
            featured: body.featured ?? false,
            visible: body.visible ?? true,
            updatedAt: new Date().toISOString()
          };
          draft.playlists.playlists.push(created);
          return created;
        });
        return sendJson(res, 201, saved);
      }
      if (method === "GET" && route === "/admin/samples") {
        return sendJson(res, 200, deps.publisher.getDraft().samples);
      }
      if (method === "POST" && route === "/admin/samples") {
        const body = await readJsonBody<SampleBankRecord>(req);
        const saved = await deps.publisher.mutateDraft((draft) => {
          const id = body.id || `bank-${crypto.randomUUID().slice(0, 8)}`;
          const rec: SampleBankRecord = { ...body, id, pads: (body.pads ?? []).slice(0, 16) };
          const idx = draft.samples.banks.findIndex((b) => b.id === id);
          if (idx >= 0) draft.samples.banks[idx] = rec;
          else draft.samples.banks.push(rec);
          return rec;
        });
        return sendJson(res, 201, saved);
      }

      // === REMOTE CONFIG ===
      if (method === "GET" && route === "/admin/config") {
        return sendJson(res, 200, {
          draft: deps.publisher.getDraft().settings,
          publishedRevision: manifest?.configRevision ?? 0
        });
      }
      if (method === "POST" && route === "/admin/config/publish") {
        const body = await readJsonBody<{ settings?: unknown; expectedRevision?: number }>(req);
        if (body.settings) {
          const check = deps.publisher.validateDraftSubset("settings", body.settings);
          if (!check.valid) return sendError(res, 400, "INVALID_CONFIG", check.errors.join("; "), check.errors);
          await deps.publisher.mutateDraft((draft) => {
            draft.settings = body.settings as typeof draft.settings;
          });
        }
        const m = await deps.publisher.publish({
          actor: admin.sub,
          scope: "config",
          expectedRevision: body.expectedRevision,
          idempotencyKey: String(req.headers["idempotency-key"] ?? "") || undefined
        });
        return sendJson(res, 200, { manifest: m });
      }

      // === LIBRARY PUBLISH ===
      if (method === "POST" && route === "/admin/library/publish") {
        const body = await readJsonBody<{ expectedRevision?: number }>(req);
        const m = await deps.publisher.publish({
          actor: admin.sub,
          scope: "library",
          expectedRevision: body.expectedRevision,
          idempotencyKey: String(req.headers["idempotency-key"] ?? "") || undefined
        });
        return sendJson(res, 200, { manifest: m });
      }

      // === RELEASES ===
      if (method === "GET" && route === "/admin/releases") {
        const draft = deps.publisher.getDraft();
        const githubReleases = await deps.github.fetchLatestReleases().catch(() => []);
        return sendJson(res, 200, {
          versionPolicy: draft.version,
          githubConfigured: deps.github.isConfigured(),
          githubReleases
        });
      }
      if (method === "POST" && route === "/admin/releases") {
        const body = await readJsonBody<Record<string, unknown>>(req);
        const check = deps.github.validateCandidateRelease(body);
        if (!check.ok) return sendError(res, 400, "INVALID_RELEASE", check.error);
        await deps.publisher.mutateDraft((draft) => {
          if (draft.version.latestRelease) {
            draft.version.history = [draft.version.latestRelease, ...(draft.version.history ?? []).slice(0, 19)];
          }
          draft.version.latestRelease = check.release;
          if (typeof body.minimumSupportedVersionCode === "number" && body.minimumSupportedVersionCode >= 1) {
            draft.version.minimumSupportedVersionCode = body.minimumSupportedVersionCode;
          }
          draft.version.updatedAt = new Date().toISOString();
        });
        const m = await deps.publisher.publish({ actor: admin.sub, scope: "version" });
        deps.audit.record({ level: "info", category: "release", actor: admin.sub, action: "release_published", detail: { versionName: check.release.versionName, versionCode: check.release.versionCode } });
        return sendJson(res, 200, { release: check.release, manifest: m });
      }

      // === BACKUPS & RESTORE ===
      const restoreMatch = /^\/admin\/backups\/(\d+)\/restore$/.exec(route);
      if (method === "POST" && restoreMatch) {
        const rev = Number(restoreMatch[1]);
        const m = await deps.publisher.restoreBackup(rev, admin.sub);
        return sendJson(res, 200, { restoredFromRevision: rev, manifest: m });
      }

      // === DEVICES ===
      if (method === "GET" && route === "/admin/devices") {
        return sendJson(res, 200, { metrics: deps.devices.getMetrics(), devices: deps.devices.listDevices(), syncReports: deps.devices.listSyncReports(30) });
      }
      const approveMatch = /^\/admin\/devices\/([0-9a-f-]+)\/approve$/i.exec(route);
      if (method === "POST" && approveMatch) {
        const d = deps.devices.approveDevice(approveMatch[1]);
        if (!d) return sendError(res, 404, "DEVICE_NOT_FOUND", "Device not found.");
        deps.audit.record({ level: "info", category: "device", actor: admin.sub, action: "device_approved", detail: { deviceId: d.deviceId } });
        return sendJson(res, 200, d);
      }
      const revokeMatch = /^\/admin\/devices\/([0-9a-f-]+)\/revoke$/i.exec(route);
      if (method === "POST" && revokeMatch) {
        const d = deps.devices.revokeDevice(revokeMatch[1]);
        if (!d) return sendError(res, 404, "DEVICE_NOT_FOUND", "Device not found.");
        deps.audit.record({ level: "warn", category: "device", actor: admin.sub, action: "device_revoked", detail: { deviceId: d.deviceId } });
        return sendJson(res, 200, d);
      }
      if (method === "POST" && route === "/admin/activation-codes") {
        const body = await readJsonBody<{ label?: string; validHours?: number }>(req);
        const created = deps.devices.createActivationCode(body.label, body.validHours ?? 48);
        deps.audit.record({ level: "info", category: "device", actor: admin.sub, action: "activation_code_created" });
        return sendJson(res, 201, created);
      }

      // === SECURITY & LOGS ===
      if (method === "POST" && route === "/admin/sessions/invalidate-all") {
        deps.auth.invalidateAllSessions();
        deps.audit.record({ level: "warn", category: "security", actor: admin.sub, action: "all_sessions_invalidated" });
        return sendJson(res, 200, { ok: true });
      }
      if (method === "GET" && route === "/admin/logs") {
        const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") ?? 100)));
        const category = url.searchParams.get("category") ?? undefined;
        return sendJson(res, 200, { logs: deps.audit.listRecent(limit, category) });
      }
    }

    sendError(res, 404, "NOT_FOUND", `Route ${method} ${pathname} not found.`);
  } catch (err) {
    if (err instanceof RevisionConflictError) {
      sendError(res, 409, "REVISION_CONFLICT", err.message, {
        expectedRevision: err.expectedRevision,
        currentRevision: err.currentRevision
      });
      return;
    }
    if (err instanceof ValidationError) {
      sendError(res, 422, "VALIDATION_ERROR", err.message, err.issues);
      return;
    }
    const msg = err instanceof Error ? err.message : "Internal server error";
    deps.audit.record({ level: "error", category: "security", actor: "system", action: "unhandled_error", detail: { route, message: msg } });
    sendError(res, 500, "INTERNAL_ERROR", deps.config.nodeEnv === "production" ? "Internal server error." : msg);
  }
}
