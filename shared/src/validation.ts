import type {
  CategoriesDocument,
  ManifestDocument,
  PlaylistsDocument,
  SamplesDocument,
  SettingsDocument,
  SongsDocument,
  VersionDocument
} from "./types.ts";

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

const ID_RE = /^[a-zA-Z0-9_-]{3,64}$/;
const SHA256_RE = /^[a-f0-9]{64}$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const ALLOWED_FORMATS = new Set(["mp3", "wav", "flac", "aac", "m4a", "ogg", "opus", "aiff"]);
const ALLOWED_TEMPO_RANGES = new Set([6, 10, 16, 25, 50, 100]);
const ALLOWED_BUFFER_FRAMES = new Set([64, 128, 192, 256, 384, 512, 1024]);
const ALLOWED_CROSSFADER = new Set(["smooth", "linear", "sharp", "scratch"]);
const ALLOWED_NET_MODES = new Set(["wifi_only", "wifi_and_mobile", "ask_first", "manual"]);

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isIsoDate(v: unknown): boolean {
  return typeof v === "string" && !Number.isNaN(Date.parse(v));
}

export function validateCategoriesDocument(doc: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isObj(doc)) return { valid: false, errors: ["categories document must be an object"] };
  if (doc.schemaVersion !== 1) errors.push("schemaVersion must be 1");
  if (!Number.isInteger(doc.revision) || (doc.revision as number) < 0) errors.push("revision must be a non-negative integer");
  if (!isIsoDate(doc.updatedAt)) errors.push("updatedAt must be ISO date-time");
  if (!Array.isArray(doc.categories)) {
    errors.push("categories must be an array");
    return { valid: false, errors };
  }
  const seen = new Set<string>();
  for (const cat of doc.categories) {
    if (!isObj(cat)) {
      errors.push("category entry must be an object");
      continue;
    }
    if (typeof cat.id !== "string" || !ID_RE.test(cat.id)) errors.push(`invalid category id: ${String(cat.id)}`);
    else if (seen.has(cat.id)) errors.push(`duplicate category id: ${cat.id}`);
    else seen.add(cat.id);
    if (typeof cat.name !== "string" || cat.name.trim().length === 0 || cat.name.length > 120) {
      errors.push(`invalid category name for ${String(cat.id)}`);
    }
    if (!Number.isInteger(cat.order) || (cat.order as number) < 0) errors.push(`invalid category order for ${String(cat.id)}`);
    if (typeof cat.visible !== "boolean") errors.push(`visible must be boolean for ${String(cat.id)}`);
    if (typeof cat.archived !== "boolean") errors.push(`archived must be boolean for ${String(cat.id)}`);
    if (cat.color !== undefined && (typeof cat.color !== "string" || !HEX_COLOR_RE.test(cat.color))) {
      errors.push(`invalid category color for ${String(cat.id)}`);
    }
  }
  return { valid: errors.length === 0, errors };
}

export function validateSongsDocument(doc: unknown, validCategoryIds?: Set<string>): ValidationResult {
  const errors: string[] = [];
  if (!isObj(doc)) return { valid: false, errors: ["songs document must be an object"] };
  if (doc.schemaVersion !== 1) errors.push("schemaVersion must be 1");
  if (!Number.isInteger(doc.revision) || (doc.revision as number) < 0) errors.push("revision must be a non-negative integer");
  if (!isIsoDate(doc.updatedAt)) errors.push("updatedAt must be ISO date-time");
  if (!Array.isArray(doc.songs)) return { valid: false, errors: ["songs must be an array"] };
  const seen = new Set<string>();
  for (const song of doc.songs) {
    if (!isObj(song)) {
      errors.push("song entry must be an object");
      continue;
    }
    const id = String(song.id ?? "");
    if (!ID_RE.test(id)) errors.push(`invalid song id: ${id}`);
    else if (seen.has(id)) errors.push(`duplicate song id: ${id}`);
    else seen.add(id);
    if (typeof song.title !== "string" || song.title.trim().length === 0 || song.title.length > 200) {
      errors.push(`invalid song title for ${id}`);
    }
    if (typeof song.sha256 !== "string" || !SHA256_RE.test(song.sha256)) {
      errors.push(`invalid sha256 for ${id}`);
    }
    if (!Number.isInteger(song.contentVersion) || (song.contentVersion as number) < 1) {
      errors.push(`invalid contentVersion for ${id}`);
    }
    if (!Number.isInteger(song.size) || (song.size as number) < 0) {
      errors.push(`invalid size for ${id}`);
    }
    if (typeof song.format !== "string" || !ALLOWED_FORMATS.has(song.format)) {
      errors.push(`unsupported audio format for ${id}: ${String(song.format)}`);
    }
    if (typeof song.downloadEndpoint !== "string" || !song.downloadEndpoint.startsWith("/api/v1/songs/")) {
      errors.push(`invalid downloadEndpoint for ${id}`);
    }
    if (!Array.isArray(song.categoryIds)) {
      errors.push(`categoryIds must be an array for ${id}`);
    } else if (validCategoryIds) {
      for (const cid of song.categoryIds) {
        if (typeof cid !== "string" || !validCategoryIds.has(cid)) {
          errors.push(`song ${id} references unknown categoryId: ${String(cid)}`);
        }
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export function validatePlaylistsDocument(doc: unknown, validSongIds?: Set<string>): ValidationResult {
  const errors: string[] = [];
  if (!isObj(doc)) return { valid: false, errors: ["playlists document must be an object"] };
  if (doc.schemaVersion !== 1) errors.push("schemaVersion must be 1");
  if (!Number.isInteger(doc.revision) || (doc.revision as number) < 0) errors.push("revision must be a non-negative integer");
  if (!Array.isArray(doc.playlists)) return { valid: false, errors: ["playlists must be an array"] };
  for (const pl of doc.playlists) {
    if (!isObj(pl) || typeof pl.id !== "string" || !ID_RE.test(pl.id)) {
      errors.push("invalid playlist id");
      continue;
    }
    if (!Array.isArray(pl.songIds)) {
      errors.push(`playlist ${pl.id} songIds must be an array`);
      continue;
    }
    if (validSongIds) {
      for (const sid of pl.songIds) {
        if (typeof sid !== "string" || !validSongIds.has(sid)) {
          errors.push(`playlist ${pl.id} references unknown songId: ${String(sid)}`);
        }
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export function validateSettingsDocument(doc: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isObj(doc)) return { valid: false, errors: ["settings document must be an object"] };
  if (doc.schemaVersion !== 1) errors.push("schemaVersion must be 1");
  if (!isObj(doc.branding)) errors.push("branding is required");
  else {
    for (const cKey of ["deckAColor", "deckBColor", "accentColor", "backgroundColor", "surfaceColor"]) {
      const val = doc.branding[cKey];
      if (typeof val !== "string" || !HEX_COLOR_RE.test(val)) {
        errors.push(`branding.${cKey} must be a 6-digit hex color`);
      }
    }
  }
  if (!isObj(doc.features)) errors.push("features is required");
  if (!isObj(doc.audioDefaults)) errors.push("audioDefaults is required");
  else {
    if (!ALLOWED_TEMPO_RANGES.has(Number(doc.audioDefaults.tempoRangePercent))) {
      errors.push("audioDefaults.tempoRangePercent must be one of 6,10,16,25,50,100");
    }
    if (!ALLOWED_CROSSFADER.has(String(doc.audioDefaults.crossfaderCurve))) {
      errors.push("audioDefaults.crossfaderCurve is invalid");
    }
    if (!ALLOWED_BUFFER_FRAMES.has(Number(doc.audioDefaults.preferredBufferFrames))) {
      errors.push("audioDefaults.preferredBufferFrames is invalid");
    }
    const gain = Number(doc.audioDefaults.masterGainDb);
    if (Number.isNaN(gain) || gain < -18 || gain > 6) {
      errors.push("audioDefaults.masterGainDb must be between -18 and +6 dB");
    }
  }
  if (!isObj(doc.syncPolicy) || !ALLOWED_NET_MODES.has(String(doc.syncPolicy.defaultNetworkMode))) {
    errors.push("syncPolicy.defaultNetworkMode is invalid");
  }
  return { valid: errors.length === 0, errors };
}

export function validateSamplesDocument(doc: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isObj(doc)) return { valid: false, errors: ["samples document must be an object"] };
  if (doc.schemaVersion !== 1) errors.push("schemaVersion must be 1");
  if (!Array.isArray(doc.banks)) return { valid: false, errors: ["banks must be an array"] };
  for (const bank of doc.banks) {
    if (!isObj(bank) || typeof bank.id !== "string" || !ID_RE.test(bank.id)) {
      errors.push("invalid sample bank id");
      continue;
    }
    if (!Array.isArray(bank.pads) || bank.pads.length > 16) {
      errors.push(`bank ${bank.id} pads must be an array of <= 16 entries`);
    }
  }
  return { valid: errors.length === 0, errors };
}

export function validateVersionDocument(doc: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isObj(doc)) return { valid: false, errors: ["version document must be an object"] };
  if (doc.schemaVersion !== 1) errors.push("schemaVersion must be 1");
  if (doc.packageName !== "com.sonarix.player") errors.push("packageName must be com.sonarix.player");
  if (!Number.isInteger(doc.minimumSupportedVersionCode) || (doc.minimumSupportedVersionCode as number) < 1) {
    errors.push("minimumSupportedVersionCode must be >= 1");
  }
  if (doc.latestRelease !== null && doc.latestRelease !== undefined) {
    if (!isObj(doc.latestRelease)) errors.push("latestRelease must be object or null");
    else {
      if (!Number.isInteger(doc.latestRelease.versionCode) || (doc.latestRelease.versionCode as number) < 1) {
        errors.push("latestRelease.versionCode must be >= 1");
      }
      if (typeof doc.latestRelease.sha256 !== "string" || !SHA256_RE.test(doc.latestRelease.sha256)) {
        errors.push("latestRelease.sha256 must be 64 lowercase hex chars");
      }
      if (typeof doc.latestRelease.assetName !== "string" || !doc.latestRelease.assetName.endsWith(".apk")) {
        errors.push("latestRelease.assetName must end with .apk");
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export function validateManifestDocument(doc: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isObj(doc)) return { valid: false, errors: ["manifest must be an object"] };
  if (doc.schemaVersion !== 1) errors.push("schemaVersion must be 1");
  if (!Number.isInteger(doc.libraryRevision) || (doc.libraryRevision as number) < 0) {
    errors.push("libraryRevision must be non-negative integer");
  }
  if (!Number.isInteger(doc.configRevision) || (doc.configRevision as number) < 0) {
    errors.push("configRevision must be non-negative integer");
  }
  if (typeof doc.revisionPath !== "string" || !/^revisions\/[0-9]{6}$/.test(doc.revisionPath)) {
    errors.push("revisionPath must match revisions/000001");
  }
  if (!isObj(doc.files)) {
    errors.push("files object is required");
  } else {
    for (const key of ["songs", "categories", "playlists", "settings", "samples", "version"]) {
      const f = doc.files[key];
      if (!isObj(f) || typeof f.path !== "string" || typeof f.sha256 !== "string" || !SHA256_RE.test(f.sha256)) {
        errors.push(`files.${key} is invalid`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export function formatRevisionFolder(revision: number): string {
  return String(revision).padStart(6, "0");
}

export function validateFullBundle(bundle: {
  manifest: ManifestDocument;
  songs: SongsDocument;
  categories: CategoriesDocument;
  playlists: PlaylistsDocument;
  settings: SettingsDocument;
  samples: SamplesDocument;
  version: VersionDocument;
}): ValidationResult {
  const errors: string[] = [];
  const catRes = validateCategoriesDocument(bundle.categories);
  errors.push(...catRes.errors);
  const catIds = new Set(bundle.categories.categories.map((c) => c.id));

  const songRes = validateSongsDocument(bundle.songs, catIds);
  errors.push(...songRes.errors);
  const songIds = new Set(bundle.songs.songs.map((s) => s.id));

  errors.push(...validatePlaylistsDocument(bundle.playlists, songIds).errors);
  errors.push(...validateSettingsDocument(bundle.settings).errors);
  errors.push(...validateSamplesDocument(bundle.samples).errors);
  errors.push(...validateVersionDocument(bundle.version).errors);
  errors.push(...validateManifestDocument(bundle.manifest).errors);
  return { valid: errors.length === 0, errors };
}
