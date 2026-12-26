import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { toCamelotKey, type AudioFormat, type SongRecord } from "../../../shared/src/index.ts";
import { atomicWriteJson, ensureDir, readJsonFile } from "../storage/jsonFileStore.ts";
import type { StorageProvider } from "../storage/storageProvider.ts";
import type { PublisherService } from "./publisherService.ts";
import type { AuditService } from "./auditService.ts";

export interface UploadSession {
  uploadId: string;
  fileName: string;
  mimeType: string;
  format: AudioFormat;
  totalSize: number;
  expectedSha256: string | null;
  receivedBytes: number;
  partFilePath: string;
  title: string;
  artist: string;
  album?: string;
  categoryIds: string[];
  bpm?: number | null;
  musicalKey?: string | null;
  replaceSongId?: string | null;
  status: "uploading" | "completed" | "failed" | "cancelled";
  createdAt: string;
  updatedAt: string;
}

const ALLOWED_EXT_MAP = new Map<string, { format: AudioFormat; mimeType: string }>([
  [".mp3", { format: "mp3", mimeType: "audio/mpeg" }],
  [".wav", { format: "wav", mimeType: "audio/wav" }],
  [".flac", { format: "flac", mimeType: "audio/flac" }],
  [".aac", { format: "aac", mimeType: "audio/aac" }],
  [".m4a", { format: "m4a", mimeType: "audio/mp4" }],
  [".ogg", { format: "ogg", mimeType: "audio/ogg" }],
  [".opus", { format: "opus", mimeType: "audio/opus" }],
  [".aiff", { format: "aiff", mimeType: "audio/aiff" }],
  [".aif", { format: "aiff", mimeType: "audio/aiff" }]
]);

export function sanitizeFileName(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._ -]/g, "_").replace(/\.{2,}/g, "_").slice(0, 120) || "track.wav";
}

export class UploadService {
  private readonly uploadsDir: string;
  private readonly sessionsPath: string;
  private readonly maxBytes: number;
  private storage: StorageProvider;
  private readonly publisher: PublisherService;
  private readonly audit: AuditService;

  constructor(dataDir: string, maxBytes: number, storage: StorageProvider, publisher: PublisherService, audit: AuditService) {
    this.uploadsDir = path.join(dataDir, "private", "uploads");
    this.sessionsPath = path.join(this.uploadsDir, "sessions.json");
    this.maxBytes = maxBytes;
    this.storage = storage;
    this.publisher = publisher;
    this.audit = audit;
    ensureDir(this.uploadsDir);
  }

  setStorageProvider(provider: StorageProvider): void {
    this.storage = provider;
  }

  private readSessions(): Record<string, UploadSession> {
    return readJsonFile<Record<string, UploadSession>>(this.sessionsPath, {});
  }

  private writeSessions(sessions: Record<string, UploadSession>): void {
    atomicWriteJson(this.sessionsPath, sessions);
  }

  initSession(input: {
    fileName: string;
    totalSize: number;
    expectedSha256?: string | null;
    title?: string;
    artist?: string;
    album?: string;
    categoryIds?: string[];
    bpm?: number | null;
    musicalKey?: string | null;
    replaceSongId?: string | null;
  }): { ok: true; session: UploadSession; duplicateSongId?: string } | { ok: false; error: string } {
    if (!Number.isFinite(input.totalSize) || input.totalSize <= 0 || input.totalSize > this.maxBytes) {
      return { ok: false, error: `File size must be between 1 byte and ${this.maxBytes} bytes.` };
    }
    const safeName = sanitizeFileName(input.fileName);
    const ext = path.extname(safeName).toLowerCase();
    const spec = ALLOWED_EXT_MAP.get(ext);
    if (!spec) {
      return { ok: false, error: `Unsupported audio extension '${ext}'. Allowed: mp3, wav, flac, aac, m4a, ogg, opus, aiff.` };
    }
    if (input.expectedSha256 && !/^[a-f0-9]{64}$/.test(input.expectedSha256)) {
      return { ok: false, error: "expectedSha256 must be a 64-character lowercase hex digest." };
    }
    if (input.expectedSha256 && !input.replaceSongId) {
      const existing = this.publisher.listAllSongs().find((s) => s.sha256 === input.expectedSha256 && s.status !== "archived");
      if (existing) {
        return {
          ok: true,
          duplicateSongId: existing.id,
          session: {
            uploadId: `dup-${existing.id}`,
            fileName: safeName,
            mimeType: spec.mimeType,
            format: spec.format,
            totalSize: input.totalSize,
            expectedSha256: input.expectedSha256,
            receivedBytes: input.totalSize,
            partFilePath: "",
            title: existing.title,
            artist: existing.artist,
            categoryIds: existing.categoryIds,
            status: "completed",
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          }
        };
      }
    }
    const uploadId = `upl-${crypto.randomUUID()}`;
    const partFilePath = path.join(this.uploadsDir, `${uploadId}.part`);
    fs.writeFileSync(partFilePath, Buffer.alloc(0));
    const now = new Date().toISOString();
    const session: UploadSession = {
      uploadId,
      fileName: safeName,
      mimeType: spec.mimeType,
      format: spec.format,
      totalSize: input.totalSize,
      expectedSha256: input.expectedSha256 ?? null,
      receivedBytes: 0,
      partFilePath,
      title: (input.title?.trim() || path.basename(safeName, ext)).slice(0, 200),
      artist: (input.artist?.trim() || "Unknown Artist").slice(0, 200),
      album: input.album?.slice(0, 200),
      categoryIds: input.categoryIds?.length ? input.categoryIds : ["cat-edm-songs"],
      bpm: input.bpm ?? null,
      musicalKey: input.musicalKey ?? null,
      replaceSongId: input.replaceSongId ?? null,
      status: "uploading",
      createdAt: now,
      updatedAt: now
    };
    const sessions = this.readSessions();
    sessions[uploadId] = session;
    this.writeSessions(sessions);
    return { ok: true, session };
  }

  async appendChunk(
    uploadId: string,
    offset: number,
    chunk: Buffer,
    actor: string
  ): Promise<{ ok: true; receivedBytes: number; completed: boolean; song?: SongRecord } | { ok: false; status: number; error: string }> {
    const sessions = this.readSessions();
    const session = sessions[uploadId];
    if (!session) return { ok: false, status: 404, error: "Upload session not found." };
    if (session.status !== "uploading") return { ok: false, status: 409, error: `Upload session is ${session.status}.` };
    if (offset !== session.receivedBytes) {
      return { ok: false, status: 409, error: `Offset mismatch: expected ${session.receivedBytes}, received ${offset}.` };
    }
    if (session.receivedBytes + chunk.length > session.totalSize) {
      return { ok: false, status: 400, error: "Chunk exceeds declared totalSize." };
    }
    const fd = fs.openSync(session.partFilePath, "r+");
    try {
      fs.writeSync(fd, chunk, 0, chunk.length, offset);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    session.receivedBytes += chunk.length;
    session.updatedAt = new Date().toISOString();
    sessions[uploadId] = session;
    this.writeSessions(sessions);

    if (session.receivedBytes < session.totalSize) {
      return { ok: true, receivedBytes: session.receivedBytes, completed: false };
    }

    // Finalize: verify SHA-256 before moving into managed storage
    const fullHash = crypto.createHash("sha256");
    const rfd = fs.openSync(session.partFilePath, "r");
    const buf = Buffer.alloc(65536);
    let n = 0;
    try {
      while ((n = fs.readSync(rfd, buf, 0, buf.length, null)) > 0) {
        fullHash.update(buf.subarray(0, n));
      }
    } finally {
      fs.closeSync(rfd);
    }
    const actualSha256 = fullHash.digest("hex");
    if (session.expectedSha256 && actualSha256 !== session.expectedSha256) {
      session.status = "failed";
      sessions[uploadId] = session;
      this.writeSessions(sessions);
      try {
        fs.unlinkSync(session.partFilePath);
      } catch {}
      return { ok: false, status: 422, error: "Integrity check failed: SHA-256 digest mismatch." };
    }

    const songId = session.replaceSongId || `song-${crypto.randomUUID().slice(0, 8)}`;
    const primaryCat = this.publisher.getDraft().categories.categories.find((c) => c.id === session.categoryIds[0]);
    const folderName = sanitizeFileName(primaryCat?.name ?? "EDM Songs");
    const storageRelPath = `Music/${folderName}/${songId}-${Date.now()}-${session.fileName}`;
    await this.storage.putFileFromPath(storageRelPath, session.partFilePath, session.mimeType);

    try {
      fs.unlinkSync(session.partFilePath);
    } catch {}

    const now = new Date().toISOString();
    const song = await this.publisher.mutateDraft((draft) => {
      draft.songStoragePaths[songId] = storageRelPath;
      const existing = draft.songs.songs.find((s) => s.id === songId);
      if (existing) {
        existing.contentVersion += 1;
        existing.size = session.totalSize;
        existing.sha256 = actualSha256;
        existing.mimeType = session.mimeType;
        existing.format = session.format;
        existing.updatedAt = now;
        return existing;
      }
      const created: SongRecord = {
        id: songId,
        title: session.title,
        artist: session.artist,
        album: session.album,
        categoryIds: session.categoryIds,
        bpm: session.bpm ?? null,
        musicalKey: session.musicalKey ?? null,
        camelotKey: toCamelotKey(session.musicalKey),
        durationMs: 0,
        sampleRate: 44100,
        channels: 2,
        format: session.format,
        mimeType: session.mimeType,
        contentVersion: 1,
        size: session.totalSize,
        sha256: actualSha256,
        artworkEndpoint: null,
        artworkSha256: null,
        downloadEndpoint: `/api/v1/songs/${songId}/download`,
        downloadPolicy: "default",
        featured: false,
        order: draft.songs.songs.length + 1,
        status: "draft",
        addedAt: now,
        updatedAt: now
      };
      draft.songs.songs.push(created);
      return created;
    });

    session.status = "completed";
    sessions[uploadId] = session;
    this.writeSessions(sessions);

    this.audit.record({
      level: "info",
      category: "upload",
      actor,
      action: session.replaceSongId ? "audio_replaced" : "audio_uploaded",
      detail: { songId, size: session.totalSize, sha256: actualSha256 }
    });
    return { ok: true, receivedBytes: session.receivedBytes, completed: true, song };
  }

  getSession(uploadId: string): UploadSession | null {
    return this.readSessions()[uploadId] ?? null;
  }

  cancelSession(uploadId: string): boolean {
    const sessions = this.readSessions();
    const s = sessions[uploadId];
    if (!s) return false;
    s.status = "cancelled";
    s.updatedAt = new Date().toISOString();
    this.writeSessions(sessions);
    if (s.partFilePath && fs.existsSync(s.partFilePath)) {
      try {
        fs.unlinkSync(s.partFilePath);
      } catch {}
    }
    return true;
  }
}
