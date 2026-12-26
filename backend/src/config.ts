import path from "node:path";
import crypto from "node:crypto";

export interface AppConfig {
  nodeEnv: string;
  port: number;
  host: string;
  publicApiBaseUrl: string;
  adminOrigin: string;
  dataDir: string;
  cookieSecure: boolean;
  adminUsername: string;
  adminPasswordHash: string;
  sessionSecret: string;
  adminTotpSecret: string | null;
  tokenEncryptionKey: string;
  storageProvider: "local" | "gdrive";
  googleClientId: string;
  googleClientSecret: string;
  googleRedirectUri: string;
  googleDriveRootFolderName: string;
  githubReleasesOwner: string;
  githubReleasesRepo: string;
  githubToken: string | null;
  expectedAndroidPackage: string;
  expectedSignerSha256: string | null;
  deviceAccessMode: "open_with_registration" | "activation_required" | "admin_approval";
  activeDeviceWindowMinutes: number;
  maxAuditLogEntries: number;
  maxUploadFileBytes: number;
  loginRateLimitMax: number;
  loginRateLimitWindowSeconds: number;
  minSupportedAndroidVersionCode: number;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const env = process.env;
  const nodeEnv = env.NODE_ENV ?? "development";
  const ephemeralSecret = nodeEnv === "production" ? "" : crypto.randomBytes(32).toString("hex");
  const sessionSecret = overrides.sessionSecret ?? env.SESSION_SECRET ?? ephemeralSecret;
  const tokenEncryptionKey = overrides.tokenEncryptionKey ?? env.TOKEN_ENCRYPTION_KEY ?? crypto.createHash("sha256").update(sessionSecret || "dev-fallback").digest("hex");

  return {
    nodeEnv,
    port: Number(env.PORT ?? 4000),
    host: env.HOST ?? "127.0.0.1",
    publicApiBaseUrl: env.PUBLIC_API_BASE_URL ?? "http://localhost:4000",
    adminOrigin: env.ADMIN_ORIGIN ?? "http://localhost:3000",
    dataDir: path.resolve(env.SONARIX_DATA_DIR ?? "./data"),
    cookieSecure: (env.COOKIE_SECURE ?? (nodeEnv === "production" ? "true" : "false")) === "true",
    adminUsername: env.ADMIN_USERNAME ?? "admin",
    adminPasswordHash: env.ADMIN_PASSWORD_HASH ?? "",
    sessionSecret,
    adminTotpSecret: env.ADMIN_TOTP_SECRET?.trim() || null,
    tokenEncryptionKey,
    storageProvider: (env.STORAGE_PROVIDER === "gdrive" ? "gdrive" : "local"),
    googleClientId: env.GOOGLE_CLIENT_ID ?? "",
    googleClientSecret: env.GOOGLE_CLIENT_SECRET ?? "",
    googleRedirectUri: env.GOOGLE_REDIRECT_URI ?? "http://localhost:4000/api/v1/admin/drive/callback",
    googleDriveRootFolderName: env.GOOGLE_DRIVE_ROOT_FOLDER_NAME ?? "SONARIX PLAYER",
    githubReleasesOwner: env.GITHUB_RELEASES_OWNER ?? "",
    githubReleasesRepo: env.GITHUB_RELEASES_REPO ?? "",
    githubToken: env.GITHUB_TOKEN?.trim() || null,
    expectedAndroidPackage: env.EXPECTED_ANDROID_PACKAGE ?? "com.sonarix.player",
    expectedSignerSha256: env.EXPECTED_SIGNER_SHA256?.trim() || null,
    deviceAccessMode:
      env.DEVICE_ACCESS_MODE === "activation_required"
        ? "activation_required"
        : env.DEVICE_ACCESS_MODE === "admin_approval"
          ? "admin_approval"
          : "open_with_registration",
    activeDeviceWindowMinutes: Math.max(1, Number(env.ACTIVE_DEVICE_WINDOW_MINUTES ?? 60)),
    maxAuditLogEntries: Math.max(100, Number(env.MAX_AUDIT_LOG_ENTRIES ?? 2000)),
    maxUploadFileBytes: Math.max(1024 * 1024, Number(env.MAX_UPLOAD_FILE_BYTES ?? 262144000)),
    loginRateLimitMax: Math.max(3, Number(env.LOGIN_RATE_LIMIT_MAX ?? 10)),
    loginRateLimitWindowSeconds: Math.max(30, Number(env.LOGIN_RATE_LIMIT_WINDOW_SECONDS ?? 300)),
    minSupportedAndroidVersionCode: Math.max(1, Number(env.MIN_SUPPORTED_ANDROID_VERSION_CODE ?? 1)),
    ...overrides
  };
}
