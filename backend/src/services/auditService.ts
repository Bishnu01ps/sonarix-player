import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ensureDir } from "../storage/jsonFileStore.ts";

export interface AuditEntry {
  id: string;
  ts: string;
  level: "info" | "warn" | "error";
  category: "auth" | "drive" | "upload" | "publish" | "device" | "release" | "config" | "security" | "sync";
  actor: string;
  action: string;
  detail?: Record<string, unknown>;
}

/**
 * Bounded operational audit logger stored in server-private JSONL (never in public manifests).
 */
export class AuditService {
  private readonly logFile: string;
  private readonly maxEntries: number;

  constructor(dataDir: string, maxEntries = 2000) {
    this.logFile = path.join(dataDir, "private", "audit.jsonl");
    this.maxEntries = maxEntries;
    ensureDir(path.dirname(this.logFile));
  }

  record(entry: Omit<AuditEntry, "id" | "ts">): AuditEntry {
    const full: AuditEntry = {
      id: crypto.randomUUID(),
      ts: new Date().toISOString(),
      ...entry
    };
    fs.appendFileSync(this.logFile, JSON.stringify(full) + "\n", { encoding: "utf8", mode: 0o600 });
    this.trimIfNeeded();
    return full;
  }

  private trimIfNeeded(): void {
    try {
      const lines = fs.readFileSync(this.logFile, "utf8").split("\n").filter(Boolean);
      if (lines.length <= this.maxEntries + 100) return;
      const kept = lines.slice(lines.length - this.maxEntries);
      fs.writeFileSync(this.logFile, kept.join("\n") + "\n", { encoding: "utf8", mode: 0o600 });
    } catch {
      // Best-effort rotation
    }
  }

  listRecent(limit = 100, category?: string): AuditEntry[] {
    if (!fs.existsSync(this.logFile)) return [];
    const lines = fs.readFileSync(this.logFile, "utf8").split("\n").filter(Boolean);
    const parsed: AuditEntry[] = [];
    for (let i = lines.length - 1; i >= 0 && parsed.length < limit; i--) {
      try {
        const entry = JSON.parse(lines[i]) as AuditEntry;
        if (!category || entry.category === category) parsed.push(entry);
      } catch {
        // Skip malformed line
      }
    }
    return parsed;
  }
}
