import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { Readable } from "node:stream";
import { decryptSecret, encryptSecret } from "../crypto/tokens.ts";
import { atomicWriteJson, readJsonFile } from "./jsonFileStore.ts";
import type {
  ObjectStreamResult,
  StorageProvider,
  StorageQuotaInfo,
  StoredObjectMeta,
  StreamRangeOptions
} from "./storageProvider.ts";

interface DrivePrivateState {
  encryptedRefreshToken: string | null;
  accountEmail: string | null;
  rootFolderId: string | null;
  folderMap: Record<string, string>;
  fileMap: Record<string, string>; // managed relativePath -> Google Drive fileId
  connectedAt: string | null;
}

const DEFAULT_STATE: DrivePrivateState = {
  encryptedRefreshToken: null,
  accountEmail: null,
  rootFolderId: null,
  folderMap: {},
  fileMap: {},
  connectedAt: null
};

const OAUTH_SCOPE = "https://www.googleapis.com/auth/drive.file";

/**
 * Least-privilege Google Drive API v3 REST client.
 * - Uses `drive.file` scope so unrelated Drive files are never accessible.
 * - Encrypts refresh tokens with AES-256-GCM at rest in server-private JSON.
 * - Never leaks tokens, Drive file IDs, or public sharing links to clients.
 * - Restricts deletion exclusively to IDs recorded in `fileMap`.
 */
export class GoogleDriveStorageProvider implements StorageProvider {
  readonly kind = "gdrive" as const;
  private readonly statePath: string;
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly redirectUri: string;
  private readonly encryptionKey: string;
  private readonly rootFolderName: string;
  private cachedAccessToken: string | null = null;
  private cachedTokenExpiryMs = 0;

  constructor(opts: {
    dataDir: string;
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    encryptionKey: string;
    rootFolderName?: string;
  }) {
    this.statePath = path.join(opts.dataDir, "private", "drive-state.json");
    this.clientId = opts.clientId;
    this.clientSecret = opts.clientSecret;
    this.redirectUri = opts.redirectUri;
    this.encryptionKey = opts.encryptionKey;
    this.rootFolderName = opts.rootFolderName ?? "SONARIX PLAYER";
  }

  private readState(): DrivePrivateState {
    return readJsonFile<DrivePrivateState>(this.statePath, { ...DEFAULT_STATE, folderMap: {}, fileMap: {} });
  }

  private writeState(state: DrivePrivateState): void {
    atomicWriteJson(this.statePath, state);
  }

  isConfigured(): boolean {
    return Boolean(this.clientId && this.clientSecret && this.redirectUri);
  }

  isConnected(): boolean {
    return Boolean(this.readState().encryptedRefreshToken);
  }

  buildAuthorizationUrl(stateToken: string): string {
    if (!this.isConfigured()) {
      throw new Error("Google Drive OAuth client ID/secret are not configured.");
    }
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", this.clientId);
    url.searchParams.set("redirect_uri", this.redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", OAUTH_SCOPE);
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "consent");
    url.searchParams.set("state", stateToken);
    return url.toString();
  }

  async exchangeCodeAndConnect(code: string): Promise<{ accountEmail: string | null; rootFolderId: string }> {
    const body = new URLSearchParams({
      code,
      client_id: this.clientId,
      client_secret: this.clientSecret,
      redirect_uri: this.redirectUri,
      grant_type: "authorization_code"
    });
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body
    });
    if (!res.ok) {
      throw new Error(`Google OAuth token exchange failed (${res.status})`);
    }
    const data = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number };
    if (!data.refresh_token) {
      throw new Error("Google OAuth did not return a refresh token. Reconnect with consent prompt.");
    }
    this.cachedAccessToken = data.access_token;
    this.cachedTokenExpiryMs = Date.now() + (data.expires_in - 60) * 1000;

    const aboutRes = await fetch("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)", {
      headers: { Authorization: `Bearer ${data.access_token}` }
    });
    let email: string | null = null;
    if (aboutRes.ok) {
      const about = (await aboutRes.json()) as { user?: { emailAddress?: string } };
      email = about.user?.emailAddress ?? null;
    }

    const state = this.readState();
    state.encryptedRefreshToken = encryptSecret(data.refresh_token, this.encryptionKey);
    state.accountEmail = email;
    state.connectedAt = new Date().toISOString();
    this.writeState(state);

    await this.bootstrapStructure();
    return { accountEmail: email, rootFolderId: this.readState().rootFolderId ?? "" };
  }

  /**
   * Disconnects OAuth credentials without touching or deleting any cloud files.
   */
  disconnect(): void {
    this.cachedAccessToken = null;
    this.cachedTokenExpiryMs = 0;
    const state = this.readState();
    state.encryptedRefreshToken = null;
    state.connectedAt = null;
    this.writeState(state);
  }

  private async getAccessToken(): Promise<string> {
    if (this.cachedAccessToken && Date.now() < this.cachedTokenExpiryMs) {
      return this.cachedAccessToken;
    }
    const state = this.readState();
    if (!state.encryptedRefreshToken) {
      throw new Error("Google Drive is not connected.");
    }
    const refreshToken = decryptSecret(state.encryptedRefreshToken, this.encryptionKey);
    const body = new URLSearchParams({
      refresh_token: refreshToken,
      client_id: this.clientId,
      client_secret: this.clientSecret,
      grant_type: "refresh_token"
    });
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body
    });
    if (!res.ok) {
      throw new Error(`Google Drive token refresh failed (${res.status})`);
    }
    const data = (await res.json()) as { access_token: string; expires_in: number };
    this.cachedAccessToken = data.access_token;
    this.cachedTokenExpiryMs = Date.now() + (data.expires_in - 60) * 1000;
    return data.access_token;
  }

  private async ensureFolder(folderPath: string, parentId?: string): Promise<string> {
    const state = this.readState();
    if (state.folderMap[folderPath]) return state.folderMap[folderPath];
    const token = await this.getAccessToken();
    const parts = folderPath.split("/").filter(Boolean);
    const name = parts[parts.length - 1];
    const metadata: Record<string, unknown> = {
      name,
      mimeType: "application/vnd.google-apps.folder"
    };
    if (parentId) metadata.parents = [parentId];
    const res = await fetch("https://www.googleapis.com/drive/v3/files?fields=id", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(metadata)
    });
    if (!res.ok) throw new Error(`Failed creating Drive folder ${folderPath} (${res.status})`);
    const created = (await res.json()) as { id: string };
    state.folderMap[folderPath] = created.id;
    if (folderPath === this.rootFolderName) state.rootFolderId = created.id;
    this.writeState(state);
    return created.id;
  }

  async bootstrapStructure(): Promise<void> {
    const rootId = await this.ensureFolder(this.rootFolderName);
    const musicId = await this.ensureFolder("Music", rootId);
    await this.ensureFolder("Music/EDM Songs", musicId);
    await this.ensureFolder("Music/Sound Check", musicId);
    await this.ensureFolder("Music/Drop", musicId);
    await this.ensureFolder("Samples", rootId);
    await this.ensureFolder("Artwork", rootId);
    const configId = await this.ensureFolder("Config", rootId);
    await this.ensureFolder("Config/revisions", configId);
    await this.ensureFolder("Backups", rootId);
  }

  async getQuota(): Promise<StorageQuotaInfo> {
    const state = this.readState();
    if (!state.encryptedRefreshToken) {
      return {
        provider: "gdrive",
        connected: false,
        accountEmail: null,
        usedBytes: null,
        limitBytes: null,
        freeBytes: null,
        rootFolderName: this.rootFolderName
      };
    }
    const token = await this.getAccessToken();
    const res = await fetch("https://www.googleapis.com/drive/v3/about?fields=storageQuota,user(emailAddress)", {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error(`Failed reading Drive quota (${res.status})`);
    const data = (await res.json()) as {
      user?: { emailAddress?: string };
      storageQuota?: { usage?: string; limit?: string };
    };
    const usedBytes = data.storageQuota?.usage ? Number(data.storageQuota.usage) : null;
    const limitBytes = data.storageQuota?.limit ? Number(data.storageQuota.limit) : null;
    return {
      provider: "gdrive",
      connected: true,
      accountEmail: data.user?.emailAddress ?? state.accountEmail,
      usedBytes,
      limitBytes,
      freeBytes: usedBytes !== null && limitBytes !== null ? Math.max(0, limitBytes - usedBytes) : null,
      rootFolderName: this.rootFolderName
    };
  }

  private async ensureParentForPath(relativePath: string): Promise<string> {
    const parts = relativePath.replace(/\\/g, "/").split("/").filter(Boolean);
    const dirs = parts.slice(0, -1);
    let currentParent = this.readState().rootFolderId ?? (await this.ensureFolder(this.rootFolderName));
    let built = "";
    for (const d of dirs) {
      built = built ? `${built}/${d}` : d;
      currentParent = await this.ensureFolder(built, currentParent);
    }
    return currentParent;
  }

  async putObject(relativePath: string, data: Buffer | string, mimeType: string): Promise<StoredObjectMeta> {
    const buf = typeof data === "string" ? Buffer.from(data, "utf8") : data;
    const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
    const token = await this.getAccessToken();
    const state = this.readState();
    const existingId = state.fileMap[relativePath];
    const fileName = path.posix.basename(relativePath.replace(/\\/g, "/"));

    let uploadUrl: string;
    let method: "POST" | "PATCH" = "POST";
    if (existingId) {
      uploadUrl = `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingId)}?uploadType=resumable`;
      method = "PATCH";
    } else {
      uploadUrl = "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable";
    }
    const parentId = existingId ? undefined : await this.ensureParentForPath(relativePath);
    const metaPayload = existingId ? { name: fileName } : { name: fileName, parents: [parentId] };

    const initRes = await fetch(uploadUrl, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": mimeType,
        "X-Upload-Content-Length": String(buf.length)
      },
      body: JSON.stringify(metaPayload)
    });
    if (!initRes.ok) throw new Error(`Drive resumable init failed (${initRes.status})`);
    const sessionUrl = initRes.headers.get("location");
    if (!sessionUrl) throw new Error("Drive resumable session URL missing");

    const uploadRes = await fetch(sessionUrl, {
      method: "PUT",
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(buf.length)
      },
      body: new Uint8Array(buf)
    });
    if (!uploadRes.ok) throw new Error(`Drive upload failed (${uploadRes.status})`);
    const uploaded = (await uploadRes.json()) as { id: string };
    const updatedState = this.readState();
    updatedState.fileMap[relativePath] = uploaded.id;
    this.writeState(updatedState);
    return { objectId: uploaded.id, relativePath, size: buf.length, sha256, mimeType };
  }

  async putFileFromPath(relativePath: string, sourceFilePath: string, mimeType: string): Promise<StoredObjectMeta> {
    const buf = fs.readFileSync(sourceFilePath);
    return this.putObject(relativePath, buf, mimeType);
  }

  async getObjectBuffer(relativePath: string): Promise<Buffer | null> {
    const fileId = this.readState().fileMap[relativePath];
    if (!fileId) return null;
    const token = await this.getAccessToken();
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Drive read failed (${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  }

  async openObjectStream(relativePath: string, mimeType: string, range?: StreamRangeOptions): Promise<ObjectStreamResult | null> {
    const fileId = this.readState().fileMap[relativePath];
    if (!fileId) return null;
    const token = await this.getAccessToken();
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (range?.start !== undefined) {
      headers.Range = `bytes=${range.start}-${range.end ?? ""}`;
    }
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, { headers });
    if (res.status === 404) return null;
    if (!res.ok && res.status !== 206) throw new Error(`Drive stream failed (${res.status})`);
    const contentLength = Number(res.headers.get("content-length") ?? 0);
    const contentRange = res.headers.get("content-range");
    let totalSize = contentLength;
    let rangeStart = range?.start ?? 0;
    let rangeEnd = contentLength > 0 ? rangeStart + contentLength - 1 : 0;
    if (contentRange) {
      const m = /bytes (\d+)-(\d+)\/(\d+)/.exec(contentRange);
      if (m) {
        rangeStart = Number(m[1]);
        rangeEnd = Number(m[2]);
        totalSize = Number(m[3]);
      }
    }
    if (!res.body) throw new Error("Drive returned empty response body");
    return {
      stream: Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]),
      totalSize,
      contentLength,
      rangeStart,
      rangeEnd,
      mimeType
    };
  }

  async exists(relativePath: string): Promise<boolean> {
    return Boolean(this.readState().fileMap[relativePath]);
  }

  /**
   * Deletes ONLY files explicitly tracked inside SONARIX's managed `fileMap`.
   * Unrelated Drive files can never be deleted.
   */
  async deleteManagedObject(relativePath: string): Promise<boolean> {
    const state = this.readState();
    const fileId = state.fileMap[relativePath];
    if (!fileId) return false;
    const token = await this.getAccessToken();
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.ok || res.status === 404) {
      delete state.fileMap[relativePath];
      this.writeState(state);
      return true;
    }
    throw new Error(`Drive delete failed (${res.status})`);
  }
}
