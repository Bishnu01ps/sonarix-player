export const SCHEMA_VERSION = 1 as const;
export const ANDROID_PACKAGE_NAME = "com.sonarix.player" as const;

export type AudioFormat = "mp3" | "wav" | "flac" | "aac" | "m4a" | "ogg" | "opus" | "aiff";
export type SongStatus = "draft" | "published" | "archived" | "unpublished";
export type DownloadPolicy = "default" | "wifi_only" | "preload" | "on_demand";
export type CrossfaderCurve = "smooth" | "linear" | "sharp" | "scratch";
export type NetworkMode = "wifi_only" | "wifi_and_mobile" | "ask_first" | "manual";
export type TriggerMode = "one_shot" | "hold" | "loop" | "retrigger";
export type ReleaseChannel = "stable" | "beta" | "canary";

export interface FileRef {
  path: string;
  sha256: string;
  size: number;
}

export interface ManifestSummary {
  songCount: number;
  categoryCount: number;
  playlistCount: number;
  sampleBankCount: number;
  totalAudioBytes: number;
}

export interface ManifestDocument {
  schemaVersion: 1;
  libraryRevision: number;
  configRevision: number;
  publishedAt: string;
  publishedBy?: string;
  previousRevision?: number | null;
  revisionPath: string;
  files: {
    songs: FileRef;
    categories: FileRef;
    playlists: FileRef;
    settings: FileRef;
    samples: FileRef;
    version: FileRef;
  };
  summary: ManifestSummary;
}

export interface SongRecord {
  id: string;
  title: string;
  artist: string;
  album?: string;
  categoryIds: string[];
  tags?: string[];
  description?: string;
  bpm?: number | null;
  musicalKey?: string | null;
  camelotKey?: string | null;
  durationMs: number;
  sampleRate?: number;
  channels?: number;
  bitrateKbps?: number | null;
  format: AudioFormat;
  mimeType: string;
  contentVersion: number;
  size: number;
  sha256: string;
  artworkEndpoint?: string | null;
  artworkSha256?: string | null;
  downloadEndpoint: string;
  downloadPolicy?: DownloadPolicy;
  featured?: boolean;
  order?: number;
  status: SongStatus;
  addedAt?: string;
  updatedAt?: string;
}

export interface SongsDocument {
  schemaVersion: 1;
  revision: number;
  updatedAt: string;
  songs: SongRecord[];
}

export interface CategoryRecord {
  id: string;
  name: string;
  parentId?: string | null;
  description?: string;
  color?: string;
  icon?: string;
  artworkEndpoint?: string | null;
  order: number;
  visible: boolean;
  archived: boolean;
  isDefaultSeed?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CategoriesDocument {
  schemaVersion: 1;
  revision: number;
  updatedAt: string;
  categories: CategoryRecord[];
}

export interface PlaylistRecord {
  id: string;
  name: string;
  description?: string;
  color?: string;
  artworkEndpoint?: string | null;
  songIds: string[];
  order: number;
  featured?: boolean;
  visible: boolean;
  updatedAt?: string;
}

export interface PlaylistsDocument {
  schemaVersion: 1;
  revision: number;
  updatedAt: string;
  playlists: PlaylistRecord[];
}

export interface AnnouncementRecord {
  id: string;
  title: string;
  message: string;
  severity: "info" | "warning" | "release";
  active: boolean;
  createdAt: string;
  expiresAt?: string | null;
}

export interface SettingsDocument {
  schemaVersion: 1;
  revision: number;
  updatedAt: string;
  branding: {
    appTitle: string;
    welcomeText: string;
    bannerText?: string | null;
    splashArtworkEndpoint?: string | null;
    deckAColor: string;
    deckBColor: string;
    accentColor: string;
    backgroundColor: string;
    surfaceColor: string;
  };
  features: {
    samplerEnabled: boolean;
    recordingEnabled: boolean;
    automixEnabled: boolean;
    effectsEnabled: boolean;
    localImportEnabled: boolean;
    playlistsEnabled: boolean;
    syncEnabled: boolean;
  };
  audioDefaults: {
    tempoRangePercent: 6 | 10 | 16 | 25 | 50 | 100;
    crossfaderCurve: CrossfaderCurve;
    preferredBufferFrames: 64 | 128 | 192 | 256 | 384 | 512 | 1024;
    masterGainDb: number;
    limiterEnabled: boolean;
    eqLowKillHz: number;
    eqHighKillHz: number;
    defaultFxPreset?: string;
  };
  syncPolicy: {
    defaultNetworkMode: NetworkMode;
    largeTransferConfirmBytes: number;
    updateReminderHours: number;
    backgroundSyncEnabled: boolean;
  };
  announcements: AnnouncementRecord[];
}

export interface SamplePadRecord {
  index: number;
  label: string;
  sampleId?: string | null;
  sha256?: string | null;
  size?: number | null;
  mimeType?: string | null;
  downloadEndpoint?: string | null;
  triggerMode: TriggerMode;
  gain: number;
  beatSync: boolean;
  color: string;
}

export interface SampleBankRecord {
  id: string;
  name: string;
  description?: string;
  order: number;
  pads: SamplePadRecord[];
}

export interface SamplesDocument {
  schemaVersion: 1;
  revision: number;
  updatedAt: string;
  banks: SampleBankRecord[];
}

export interface ReleaseInfo {
  versionName: string;
  versionCode: number;
  tagName: string;
  releaseNotes: string;
  assetName: string;
  downloadUrl: string;
  sha256: string;
  size: number;
  signerSha256?: string | null;
  channel: ReleaseChannel;
  scheduledAt?: string | null;
  publishedAt: string;
  published: boolean;
}

export interface VersionDocument {
  schemaVersion: 1;
  revision: number;
  updatedAt: string;
  packageName: typeof ANDROID_PACKAGE_NAME;
  minimumSupportedVersionCode: number;
  expectedSignerSha256?: string | null;
  channel: ReleaseChannel;
  latestRelease: ReleaseInfo | null;
  history?: ReleaseInfo[];
}
