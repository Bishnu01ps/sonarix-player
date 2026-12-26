import type { AppConfig } from "../config.ts";
import type { ReleaseChannel, ReleaseInfo } from "../../../shared/src/index.ts";

interface GitHubAsset {
  name: string;
  size: number;
  browser_download_url: string;
  digest?: string;
}

interface GitHubRelease {
  tag_name: string;
  name: string;
  body: string;
  prerelease: boolean;
  published_at: string;
  assets: GitHubAsset[];
}

export class GitHubReleaseService {
  private readonly config: AppConfig;
  constructor(config: AppConfig) {
    this.config = config;
  }

  isConfigured(): boolean {
    return Boolean(this.config.githubReleasesOwner && this.config.githubReleasesRepo);
  }

  async fetchLatestReleases(): Promise<GitHubRelease[]> {
    if (!this.isConfigured()) return [];
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "SONARIX-PLAYER-Server/1.0.0"
    };
    if (this.config.githubToken) headers.Authorization = `Bearer ${this.config.githubToken}`;
    const url = `https://api.github.com/repos/${encodeURIComponent(this.config.githubReleasesOwner)}/${encodeURIComponent(this.config.githubReleasesRepo)}/releases?per_page=10`;
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`GitHub Releases API returned HTTP ${res.status}`);
    return (await res.json()) as GitHubRelease[];
  }

  validateCandidateRelease(input: Partial<ReleaseInfo>): { ok: true; release: ReleaseInfo } | { ok: false; error: string } {
    if (!input.versionName || !/^[0-9]+\.[0-9]+\.[0-9]+([+-][0-9A-Za-z.-]+)?$/.test(input.versionName)) {
      return { ok: false, error: "versionName must follow semantic versioning (e.g. 1.0.1)." };
    }
    if (!Number.isInteger(input.versionCode) || (input.versionCode ?? 0) < 1) {
      return { ok: false, error: "versionCode must be a positive integer." };
    }
    if (!input.assetName || !input.assetName.endsWith(".apk")) {
      return { ok: false, error: "assetName must end with .apk." };
    }
    if (!input.downloadUrl || !input.downloadUrl.startsWith("https://")) {
      return { ok: false, error: "downloadUrl must use HTTPS." };
    }
    if (!input.sha256 || !/^[a-f0-9]{64}$/.test(input.sha256)) {
      return { ok: false, error: "sha256 must be a valid 64-character lowercase hex digest." };
    }
    if (!Number.isInteger(input.size) || (input.size ?? 0) <= 0) {
      return { ok: false, error: "size must be a positive integer byte count." };
    }
    const channel: ReleaseChannel = input.channel === "beta" || input.channel === "canary" ? input.channel : "stable";
    return {
      ok: true,
      release: {
        versionName: input.versionName,
        versionCode: input.versionCode!,
        tagName: input.tagName || `v${input.versionName}`,
        releaseNotes: (input.releaseNotes ?? "").slice(0, 10000),
        assetName: input.assetName,
        downloadUrl: input.downloadUrl,
        sha256: input.sha256,
        size: input.size!,
        signerSha256: input.signerSha256 ?? this.config.expectedSignerSha256 ?? null,
        channel,
        scheduledAt: input.scheduledAt ?? null,
        publishedAt: input.publishedAt ?? new Date().toISOString(),
        published: input.published ?? true
      }
    };
  }
}
