import type { Readable } from "node:stream";

export interface StoredObjectMeta {
  objectId: string;
  relativePath: string;
  size: number;
  sha256: string;
  mimeType: string;
}

export interface StorageQuotaInfo {
  provider: "local" | "gdrive";
  connected: boolean;
  accountEmail: string | null;
  usedBytes: number | null;
  limitBytes: number | null;
  freeBytes: number | null;
  rootFolderName: string;
}

export interface StreamRangeOptions {
  start?: number;
  end?: number;
}

export interface ObjectStreamResult {
  stream: Readable;
  totalSize: number;
  contentLength: number;
  rangeStart: number;
  rangeEnd: number;
  mimeType: string;
}

/**
 * Provider abstraction isolating Google Drive API v3 from local file storage
 * (and enabling future S3-compatible object storage without changing business logic).
 */
export interface StorageProvider {
  readonly kind: "local" | "gdrive";
  bootstrapStructure(): Promise<void>;
  getQuota(): Promise<StorageQuotaInfo>;
  putObject(relativePath: string, data: Buffer | string, mimeType: string): Promise<StoredObjectMeta>;
  putFileFromPath(relativePath: string, sourceFilePath: string, mimeType: string): Promise<StoredObjectMeta>;
  getObjectBuffer(relativePath: string): Promise<Buffer | null>;
  openObjectStream(relativePath: string, mimeType: string, range?: StreamRangeOptions): Promise<ObjectStreamResult | null>;
  exists(relativePath: string): Promise<boolean>;
  deleteManagedObject(relativePath: string): Promise<boolean>;
}
