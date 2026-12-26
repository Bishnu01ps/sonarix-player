import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { atomicWriteFile, ensureDir, safeJoin } from "./jsonFileStore.ts";
import type {
  ObjectStreamResult,
  StorageProvider,
  StorageQuotaInfo,
  StoredObjectMeta,
  StreamRangeOptions
} from "./storageProvider.ts";

const INITIAL_DIRS = [
  "Music/EDM Songs",
  "Music/Sound Check",
  "Music/Drop",
  "Samples",
  "Artwork",
  "Config/revisions",
  "Backups"
];

export class LocalFileStorageProvider implements StorageProvider {
  readonly kind = "local" as const;
  private readonly rootDir: string;
  private readonly rootFolderName: string;

  constructor(dataDir: string, rootFolderName = "SONARIX PLAYER") {
    this.rootFolderName = rootFolderName;
    this.rootDir = path.join(dataDir, "storage", rootFolderName);
  }

  getRootDir(): string {
    return this.rootDir;
  }

  async bootstrapStructure(): Promise<void> {
    for (const rel of INITIAL_DIRS) {
      ensureDir(safeJoin(this.rootDir, rel));
    }
  }

  private computeDirSize(dir: string): number {
    if (!fs.existsSync(dir)) return 0;
    let total = 0;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) total += this.computeDirSize(full);
      else if (entry.isFile()) total += fs.statSync(full).size;
    }
    return total;
  }

  async getQuota(): Promise<StorageQuotaInfo> {
    ensureDir(this.rootDir);
    const usedBytes = this.computeDirSize(this.rootDir);
    let freeBytes: number | null = null;
    let limitBytes: number | null = null;
    try {
      const st = fs.statfsSync(this.rootDir);
      freeBytes = Number(st.bavail) * Number(st.bsize);
      limitBytes = Number(st.blocks) * Number(st.bsize);
    } catch {
      // Unsupported on older FS adapters
    }
    return {
      provider: "local",
      connected: true,
      accountEmail: null,
      usedBytes,
      limitBytes,
      freeBytes,
      rootFolderName: this.rootFolderName
    };
  }

  async putObject(relativePath: string, data: Buffer | string, mimeType: string): Promise<StoredObjectMeta> {
    const target = safeJoin(this.rootDir, relativePath);
    const buf = typeof data === "string" ? Buffer.from(data, "utf8") : data;
    atomicWriteFile(target, buf);
    const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
    return {
      objectId: `local:${relativePath}`,
      relativePath,
      size: buf.length,
      sha256,
      mimeType
    };
  }

  async putFileFromPath(relativePath: string, sourceFilePath: string, mimeType: string): Promise<StoredObjectMeta> {
    const target = safeJoin(this.rootDir, relativePath);
    ensureDir(path.dirname(target));
    const tmp = `${target}.${crypto.randomUUID()}.tmp`;
    fs.copyFileSync(sourceFilePath, tmp);
    const hash = crypto.createHash("sha256");
    const fd = fs.openSync(tmp, "r");
    const chunk = Buffer.alloc(65536);
    let bytesRead = 0;
    let size = 0;
    try {
      while ((bytesRead = fs.readSync(fd, chunk, 0, chunk.length, null)) > 0) {
        hash.update(chunk.subarray(0, bytesRead));
        size += bytesRead;
      }
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, target);
    return {
      objectId: `local:${relativePath}`,
      relativePath,
      size,
      sha256: hash.digest("hex"),
      mimeType
    };
  }

  async getObjectBuffer(relativePath: string): Promise<Buffer | null> {
    const target = safeJoin(this.rootDir, relativePath);
    if (!fs.existsSync(target)) return null;
    return fs.readFileSync(target);
  }

  async openObjectStream(relativePath: string, mimeType: string, range?: StreamRangeOptions): Promise<ObjectStreamResult | null> {
    const target = safeJoin(this.rootDir, relativePath);
    if (!fs.existsSync(target)) return null;
    const stat = fs.statSync(target);
    const totalSize = stat.size;
    const start = Math.max(0, Math.min(range?.start ?? 0, Math.max(0, totalSize - 1)));
    const end = range?.end !== undefined ? Math.max(start, Math.min(range.end, totalSize - 1)) : Math.max(0, totalSize - 1);
    const stream = fs.createReadStream(target, totalSize === 0 ? undefined : { start, end });
    return {
      stream,
      totalSize,
      contentLength: totalSize === 0 ? 0 : end - start + 1,
      rangeStart: start,
      rangeEnd: end,
      mimeType
    };
  }

  async exists(relativePath: string): Promise<boolean> {
    return fs.existsSync(safeJoin(this.rootDir, relativePath));
  }

  async deleteManagedObject(relativePath: string): Promise<boolean> {
    const target = safeJoin(this.rootDir, relativePath);
    if (!fs.existsSync(target)) return false;
    fs.unlinkSync(target);
    return true;
  }
}
