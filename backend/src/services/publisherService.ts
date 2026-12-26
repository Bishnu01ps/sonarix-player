import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import {
  formatRevisionFolder,
  validateCategoriesDocument,
  validateFullBundle,
  validatePlaylistsDocument,
  validateSamplesDocument,
  validateSettingsDocument,
  validateSongsDocument,
  validateVersionDocument,
  type CategoriesDocument,
  type ManifestDocument,
  type PlaylistsDocument,
  type SamplesDocument,
  type SettingsDocument,
  type SongRecord,
  type SongsDocument,
  type VersionDocument
} from "../../../shared/src/index.ts";
import { sha256Hex } from "../crypto/tokens.ts";
import { AsyncMutex, atomicWriteJson, readJsonFile } from "../storage/jsonFileStore.ts";
import type { StorageProvider } from "../storage/storageProvider.ts";
import type { AuditService } from "./auditService.ts";
import type { SseService } from "./sseService.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_CANDIDATES = [
  path.resolve(__dirname, "../../../shared/fixtures"),
  path.resolve(__dirname, "../../../../../shared/fixtures"),
  path.resolve(process.cwd(), "shared/fixtures"),
  path.resolve(process.cwd(), "../shared/fixtures")
];
const SHARED_FIXTURES_DIR = FIXTURE_CANDIDATES.find((p) => fs.existsSync(p)) ?? FIXTURE_CANDIDATES[0];

export interface DraftState {
  songs: SongsDocument;
  categories: CategoriesDocument;
  playlists: PlaylistsDocument;
  settings: SettingsDocument;
  samples: SamplesDocument;
  version: VersionDocument;
  /** Private mapping from logical songId -> managed storage relativePath */
  songStoragePaths: Record<string, string>;
  /** Private mapping from logical sampleId -> managed storage relativePath */
  sampleStoragePaths: Record<string, string>;
  /** Idempotency keys already processed */
  idempotencyCache: Record<string, { revision: number; publishedAt: string }>;
  defaultCategoriesSeeded: boolean;
}

export class RevisionConflictError extends Error {
  readonly expectedRevision: number;
  readonly currentRevision: number;

  constructor(expectedRevision: number, currentRevision: number) {
    super(`Revision conflict: expected ${expectedRevision}, current is ${currentRevision}. Reload and merge before publishing.`);
    this.name = "RevisionConflictError";
    this.expectedRevision = expectedRevision;
    this.currentRevision = currentRevision;
  }
}

export class ValidationError extends Error {
  readonly issues: string[];
  constructor(issues: string[]) {
    super(`Validation failed: ${issues.join("; ")}`);
    this.name = "ValidationError";
    this.issues = issues;
  }
}

/**
 * Single-writer atomic publisher managing draft edits, immutable revision snapshots,
 * single manifest pointer flips, backup rotation, and revision restores.
 */
export class PublisherService {
  private readonly draftPath: string;
  private readonly mutex = new AsyncMutex();
  private storage: StorageProvider;
  private readonly audit: AuditService;
  private readonly sse: SseService;
  private activeManifest: ManifestDocument | null = null;
  private activeBundle: {
    songs: SongsDocument;
    categories: CategoriesDocument;
    playlists: PlaylistsDocument;
    settings: SettingsDocument;
    samples: SamplesDocument;
    version: VersionDocument;
  } | null = null;

  constructor(dataDir: string, storage: StorageProvider, audit: AuditService, sse: SseService) {
    this.draftPath = path.join(dataDir, "private", "draft-state.json");
    this.storage = storage;
    this.audit = audit;
    this.sse = sse;
  }

  setStorageProvider(provider: StorageProvider): void {
    this.storage = provider;
  }

  private loadFixture<T>(fileName: string, fallback: T): T {
    const p = path.join(SHARED_FIXTURES_DIR, fileName);
    if (!fs.existsSync(p)) return fallback;
    return JSON.parse(fs.readFileSync(p, "utf8")) as T;
  }

  private createInitialDraft(): DraftState {
    const now = new Date().toISOString();
    const categories = this.loadFixture<CategoriesDocument>("default-categories.json", {
      schemaVersion: 1,
      revision: 1,
      updatedAt: now,
      categories: [
        { id: "cat-edm-songs", name: "EDM Songs", parentId: null, order: 1, visible: true, archived: false, isDefaultSeed: true, createdAt: now, updatedAt: now },
        { id: "cat-sound-check", name: "Sound Check", parentId: null, order: 2, visible: true, archived: false, isDefaultSeed: true, createdAt: now, updatedAt: now },
        { id: "cat-drop", name: "Drop", parentId: null, order: 3, visible: true, archived: false, isDefaultSeed: true, createdAt: now, updatedAt: now }
      ]
    });
    const settings = this.loadFixture<SettingsDocument>("settings.json", {
      schemaVersion: 1,
      revision: 1,
      updatedAt: now,
      branding: {
        appTitle: "SONARIX",
        welcomeText: "Offline-ready live DJ performance console",
        bannerText: null,
        splashArtworkEndpoint: null,
        deckAColor: "#1E90FF",
        deckBColor: "#FF7A18",
        accentColor: "#00D4FF",
        backgroundColor: "#0B0D10",
        surfaceColor: "#151920"
      },
      features: {
        samplerEnabled: true,
        recordingEnabled: true,
        automixEnabled: true,
        effectsEnabled: true,
        localImportEnabled: true,
        playlistsEnabled: true,
        syncEnabled: true
      },
      audioDefaults: {
        tempoRangePercent: 10,
        crossfaderCurve: "smooth",
        preferredBufferFrames: 256,
        masterGainDb: 0,
        limiterEnabled: true,
        eqLowKillHz: 250,
        eqHighKillHz: 4000,
        defaultFxPreset: "Club Clean"
      },
      syncPolicy: {
        defaultNetworkMode: "wifi_only",
        largeTransferConfirmBytes: 104857600,
        updateReminderHours: 24,
        backgroundSyncEnabled: true
      },
      announcements: []
    });
    const samples = this.loadFixture<SamplesDocument>("samples.json", {
      schemaVersion: 1,
      revision: 1,
      updatedAt: now,
      banks: []
    });
    const version = this.loadFixture<VersionDocument>("version.json", {
      schemaVersion: 1,
      revision: 1,
      updatedAt: now,
      packageName: "com.sonarix.player",
      minimumSupportedVersionCode: 1,
      expectedSignerSha256: null,
      channel: "stable",
      latestRelease: null,
      history: []
    });
    return {
      songs: { schemaVersion: 1, revision: 1, updatedAt: now, songs: [] },
      categories,
      playlists: { schemaVersion: 1, revision: 1, updatedAt: now, playlists: [] },
      settings,
      samples,
      version,
      songStoragePaths: {},
      sampleStoragePaths: {},
      idempotencyCache: {},
      defaultCategoriesSeeded: true
    };
  }

  async initialize(): Promise<void> {
    await this.mutex.run(async () => {
      if (this.storage.kind === "local") {
        await this.storage.bootstrapStructure();
      }
      if (!fs.existsSync(this.draftPath)) {
        const draft = this.createInitialDraft();
        atomicWriteJson(this.draftPath, draft);
        if (this.storage.kind === "local") {
          await this.publishInternal(draft, "system", "library", undefined);
        }
      } else {
        await this.loadPublishedIntoMemory();
      }
    });
  }

  getDraft(): DraftState {
    return readJsonFile<DraftState>(this.draftPath, this.createInitialDraft());
  }

  async mutateDraft<T>(fn: (draft: DraftState) => T | Promise<T>): Promise<T> {
    return this.mutex.run(async () => {
      const draft = this.getDraft();
      const result = await fn(draft);
      atomicWriteJson(this.draftPath, draft);
      return result;
    });
  }

  private async loadPublishedIntoMemory(): Promise<void> {
    const manifestBuf = await this.storage.getObjectBuffer("Config/manifest.json");
    if (!manifestBuf) return;
    const manifest = JSON.parse(manifestBuf.toString("utf8")) as ManifestDocument;
    const readDoc = async <T>(relPath: string): Promise<T | null> => {
      const b = await this.storage.getObjectBuffer(relPath);
      return b ? (JSON.parse(b.toString("utf8")) as T) : null;
    };
    const [songs, categories, playlists, settings, samples, version] = await Promise.all([
      readDoc<SongsDocument>(`Config/${manifest.files.songs.path}`),
      readDoc<CategoriesDocument>(`Config/${manifest.files.categories.path}`),
      readDoc<PlaylistsDocument>(`Config/${manifest.files.playlists.path}`),
      readDoc<SettingsDocument>(`Config/${manifest.files.settings.path}`),
      readDoc<SamplesDocument>(`Config/${manifest.files.samples.path}`),
      readDoc<VersionDocument>(`Config/${manifest.files.version.path}`)
    ]);
    if (songs && categories && playlists && settings && samples && version) {
      this.activeManifest = manifest;
      this.activeBundle = { songs, categories, playlists, settings, samples, version };
    }
  }

  getManifest(): ManifestDocument | null {
    return this.activeManifest;
  }

  getPublishedBundle() {
    if (this.activeBundle) return this.activeBundle;
    const d = this.getDraft();
    return {
      songs: d.songs,
      categories: d.categories,
      playlists: d.playlists,
      settings: d.settings,
      samples: d.samples,
      version: d.version
    };
  }

  getSongStoragePath(songId: string): string | null {
    return this.getDraft().songStoragePaths[songId] ?? null;
  }

  getSampleStoragePath(sampleId: string): string | null {
    return this.getDraft().sampleStoragePaths[sampleId] ?? null;
  }

  async publish(opts: {
    actor: string;
    scope: "library" | "config" | "version" | "all";
    expectedRevision?: number;
    idempotencyKey?: string;
    /** Test hook to simulate interruption before manifest flip */
    simulateFailureBeforeFlip?: boolean;
  }): Promise<ManifestDocument> {
    return this.mutex.run(async () => {
      const draft = this.getDraft();
      if (opts.idempotencyKey && draft.idempotencyCache[opts.idempotencyKey]) {
        const cached = draft.idempotencyCache[opts.idempotencyKey];
        if (this.activeManifest && this.activeManifest.libraryRevision === cached.revision) {
          return this.activeManifest;
        }
      }
      const currentRev =
        opts.scope === "config"
          ? this.activeManifest?.configRevision ?? 0
          : this.activeManifest?.libraryRevision ?? 0;
      if (opts.expectedRevision !== undefined && opts.expectedRevision !== currentRev) {
        throw new RevisionConflictError(opts.expectedRevision, currentRev);
      }
      return this.publishInternal(draft, opts.actor, opts.scope, opts.idempotencyKey, opts.simulateFailureBeforeFlip);
    });
  }

  private async publishInternal(
    draft: DraftState,
    actor: string,
    scope: "library" | "config" | "version" | "all",
    idempotencyKey?: string,
    simulateFailureBeforeFlip = false
  ): Promise<ManifestDocument> {
    const now = new Date().toISOString();
    const prevLibRev = this.activeManifest?.libraryRevision ?? 0;
    const prevCfgRev = this.activeManifest?.configRevision ?? 0;
    const nextLibRev = prevLibRev + 1;
    const nextCfgRev = scope === "config" || scope === "all" || scope === "version" ? prevCfgRev + 1 : Math.max(prevCfgRev, 1);
    const revFolder = formatRevisionFolder(nextLibRev);
    const revPath = `revisions/${revFolder}`;

    const publishedSongs: SongsDocument = {
      ...draft.songs,
      revision: nextLibRev,
      updatedAt: now,
      songs: draft.songs.songs.filter((s) => s.status === "published")
    };
    const publishedCategories: CategoriesDocument = { ...draft.categories, revision: nextLibRev, updatedAt: now };
    const publishedPlaylists: PlaylistsDocument = { ...draft.playlists, revision: nextLibRev, updatedAt: now };
    const publishedSettings: SettingsDocument = { ...draft.settings, revision: nextCfgRev, updatedAt: now };
    const publishedSamples: SamplesDocument = { ...draft.samples, revision: nextLibRev, updatedAt: now };
    const publishedVersion: VersionDocument = { ...draft.version, revision: nextCfgRev, updatedAt: now };

    const docs: Record<string, string> = {
      songs: JSON.stringify(publishedSongs, null, 2) + "\n",
      categories: JSON.stringify(publishedCategories, null, 2) + "\n",
      playlists: JSON.stringify(publishedPlaylists, null, 2) + "\n",
      settings: JSON.stringify(publishedSettings, null, 2) + "\n",
      samples: JSON.stringify(publishedSamples, null, 2) + "\n",
      version: JSON.stringify(publishedVersion, null, 2) + "\n"
    };

    const fileRef = (name: string) => {
      const content = docs[name];
      return {
        path: `${revPath}/${name}.json`,
        sha256: sha256Hex(content),
        size: Buffer.byteLength(content, "utf8")
      };
    };

    const manifest: ManifestDocument = {
      schemaVersion: 1,
      libraryRevision: nextLibRev,
      configRevision: nextCfgRev,
      publishedAt: now,
      publishedBy: actor,
      previousRevision: this.activeManifest?.libraryRevision ?? null,
      revisionPath: revPath,
      files: {
        songs: fileRef("songs"),
        categories: fileRef("categories"),
        playlists: fileRef("playlists"),
        settings: fileRef("settings"),
        samples: fileRef("samples"),
        version: fileRef("version")
      },
      summary: {
        songCount: publishedSongs.songs.length,
        categoryCount: publishedCategories.categories.filter((c) => !c.archived && c.visible).length,
        playlistCount: publishedPlaylists.playlists.filter((p) => p.visible).length,
        sampleBankCount: publishedSamples.banks.length,
        totalAudioBytes: publishedSongs.songs.reduce((acc, s) => acc + s.size, 0)
      }
    };

    // Validate references and schemas strictly before writing a single byte
    const validation = validateFullBundle({
      manifest,
      songs: publishedSongs,
      categories: publishedCategories,
      playlists: publishedPlaylists,
      settings: publishedSettings,
      samples: publishedSamples,
      version: publishedVersion
    });
    if (!validation.valid) {
      throw new ValidationError(validation.errors);
    }

    // 1. Write immutable revision files first
    for (const [name, content] of Object.entries(docs)) {
      await this.storage.putObject(`Config/${revPath}/${name}.json`, content, "application/json");
    }

    // 2. Write backup snapshot (includes private metadata copy for safe restore)
    await this.storage.putObject(
      `Backups/revision-${revFolder}.json`,
      JSON.stringify({ manifest, draftSnapshot: { ...draft, idempotencyCache: {} } }, null, 2) + "\n",
      "application/json"
    );

    if (simulateFailureBeforeFlip) {
      throw new Error("Simulated publish interruption before manifest pointer flip.");
    }

    // 3. Flip the single manifest pointer LAST so readers see complete old OR new revision
    await this.storage.putObject("Config/manifest.json", JSON.stringify(manifest, null, 2) + "\n", "application/json");

    draft.songs.revision = nextLibRev;
    draft.categories.revision = nextLibRev;
    draft.playlists.revision = nextLibRev;
    draft.settings.revision = nextCfgRev;
    draft.samples.revision = nextLibRev;
    draft.version.revision = nextCfgRev;
    if (idempotencyKey) {
      draft.idempotencyCache[idempotencyKey] = { revision: nextLibRev, publishedAt: now };
      const keys = Object.keys(draft.idempotencyCache);
      if (keys.length > 100) delete draft.idempotencyCache[keys[0]];
    }
    atomicWriteJson(this.draftPath, draft);

    this.activeManifest = manifest;
    this.activeBundle = {
      songs: publishedSongs,
      categories: publishedCategories,
      playlists: publishedPlaylists,
      settings: publishedSettings,
      samples: publishedSamples,
      version: publishedVersion
    };

    this.audit.record({
      level: "info",
      category: "publish",
      actor,
      action: `published_${scope}`,
      detail: { libraryRevision: nextLibRev, configRevision: nextCfgRev, songCount: manifest.summary.songCount }
    });
    this.sse.broadcast("revision_published", {
      libraryRevision: nextLibRev,
      configRevision: nextCfgRev,
      publishedAt: now,
      scope
    });
    return manifest;
  }

  async restoreBackup(revision: number, actor: string): Promise<ManifestDocument> {
    return this.mutex.run(async () => {
      const folder = formatRevisionFolder(revision);
      const buf = await this.storage.getObjectBuffer(`Backups/revision-${folder}.json`);
      if (!buf) throw new Error(`Backup for revision ${revision} not found.`);
      const parsed = JSON.parse(buf.toString("utf8")) as { draftSnapshot: DraftState };
      const restored = parsed.draftSnapshot;
      atomicWriteJson(this.draftPath, restored);
      const manifest = await this.publishInternal(restored, actor, "all");
      this.audit.record({
        level: "warn",
        category: "publish",
        actor,
        action: "backup_restored",
        detail: { restoredFromRevision: revision, newRevision: manifest.libraryRevision }
      });
      return manifest;
    });
  }

  computeChangesSince(sinceLibraryRevision: number, sinceConfigRevision: number) {
    const m = this.activeManifest;
    if (!m) return { upToDate: true, libraryRevision: 0, configRevision: 0, changed: [] as string[] };
    const changed: string[] = [];
    if (m.libraryRevision > sinceLibraryRevision) {
      changed.push("songs", "categories", "playlists", "samples");
    }
    if (m.configRevision > sinceConfigRevision) {
      changed.push("settings", "version");
    }
    return {
      upToDate: changed.length === 0,
      libraryRevision: m.libraryRevision,
      configRevision: m.configRevision,
      publishedAt: m.publishedAt,
      changed,
      summary: m.summary
    };
  }

  validateDraftSubset(kind: string, doc: unknown) {
    if (kind === "categories") return validateCategoriesDocument(doc);
    if (kind === "songs") return validateSongsDocument(doc);
    if (kind === "playlists") return validatePlaylistsDocument(doc);
    if (kind === "settings") return validateSettingsDocument(doc);
    if (kind === "samples") return validateSamplesDocument(doc);
    if (kind === "version") return validateVersionDocument(doc);
    return { valid: false, errors: ["unknown document kind"] };
  }

  listAllSongs(): SongRecord[] {
    return this.getDraft().songs.songs;
  }
}
