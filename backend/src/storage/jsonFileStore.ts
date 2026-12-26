import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

/**
 * Atomic, corruption-resistant JSON file storage helper.
 * Writes to a temp file in the same directory, fsyncs, backs up the previous file,
 * and atomically renames into place. Zero databases involved.
 */
export function ensureDir(dirPath: string): void {
  fs.mkdirSync(dirPath, { recursive: true });
}

export function atomicWriteFile(filePath: string, content: Buffer | string): void {
  const dir = path.dirname(filePath);
  ensureDir(dir);
  const tmpPath = path.join(dir, `.${path.basename(filePath)}.${crypto.randomUUID()}.tmp`);
  const fd = fs.openSync(tmpPath, "w", 0o600);
  try {
    const buf = typeof content === "string" ? Buffer.from(content, "utf8") : content;
    fs.writeFileSync(fd, buf);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  if (fs.existsSync(filePath)) {
    try {
      fs.copyFileSync(filePath, `${filePath}.bak`);
    } catch {
      // Non-fatal backup error; atomic replace still proceeds
    }
  }
  fs.renameSync(tmpPath, filePath);
}

export function atomicWriteJson(filePath: string, value: unknown): string {
  const json = JSON.stringify(value, null, 2) + "\n";
  atomicWriteFile(filePath, json);
  return json;
}

export function readJsonFile<T>(filePath: string, fallback: T): T {
  const candidates = [filePath, `${filePath}.bak`];
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    try {
      const raw = fs.readFileSync(candidate, "utf8");
      return JSON.parse(raw) as T;
    } catch {
      // Fall through to .bak if primary is corrupt
    }
  }
  return fallback;
}

export function safeJoin(baseDir: string, relativePath: string): string {
  const resolvedBase = path.resolve(baseDir);
  const normalized = relativePath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (normalized.includes("..") || normalized.includes("\0")) {
    throw new Error("Path traversal blocked");
  }
  const target = path.resolve(resolvedBase, normalized);
  if (target !== resolvedBase && !target.startsWith(resolvedBase + path.sep)) {
    throw new Error("Path traversal blocked");
  }
  return target;
}

export class AsyncMutex {
  private chain: Promise<void> = Promise.resolve();

  async run<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prev = this.chain;
    this.chain = prev.then(() => next);
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }
}
