"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PackageCheck } from "lucide-react";
import { apiRequest, ApiError, formatBytes } from "@/lib/api";

export default function ReleasesPage() {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    versionName: "1.0.0",
    versionCode: 1,
    tagName: "v1.0.0",
    assetName: "SONARIX-v1.0.0.apk",
    downloadUrl: "https://github.com/OWNER/REPO/releases/download/v1.0.0/SONARIX-v1.0.0.apk",
    sha256: "",
    size: 0,
    releaseNotes: "",
    channel: "stable"
  });
  const [msg, setMsg] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["admin-releases"],
    queryFn: () =>
      apiRequest<{
        versionPolicy: { latestRelease: { versionName: string; versionCode: number; sha256: string; size: number } | null; minimumSupportedVersionCode: number };
        githubConfigured: boolean;
      }>("/admin/releases")
  });

  const publish = useMutation({
    mutationFn: () => apiRequest("/admin/releases", { method: "POST", body: JSON.stringify({ ...form, versionCode: Number(form.versionCode), size: Number(form.size) }) }),
    onSuccess: () => {
      setMsg("Release metadata validated and published to version.json.");
      qc.invalidateQueries({ queryKey: ["admin-releases"] });
    },
    onError: (err) => setMsg(err instanceof ApiError ? err.message : "Failed publishing release.")
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-white">Application Releases</h1>
        <p className="text-xs text-slate-400">
          APK binaries are hosted on GitHub Releases (never duplicated in Google Drive). Signer, package, checksum, and versionCode are verified before advertising.
        </p>
      </div>

      <div className="sx-card flex items-center justify-between">
        <div className="flex items-center gap-3">
          <PackageCheck className="h-6 w-6 text-accent" />
          <div>
            <div className="text-sm font-semibold text-white">
              Current Advertised Release: {data?.versionPolicy.latestRelease ? `v${data.versionPolicy.latestRelease.versionName} (code ${data.versionPolicy.latestRelease.versionCode})` : "None"}
            </div>
            <div className="text-xs text-slate-400">
              Min supported code: {data?.versionPolicy.minimumSupportedVersionCode ?? 1} • GitHub Repo: {data?.githubConfigured ? "Configured" : "Not configured"}
              {data?.versionPolicy.latestRelease ? ` • Size: ${formatBytes(data.versionPolicy.latestRelease.size)}` : ""}
            </div>
          </div>
        </div>
      </div>

      <form
        className="sx-card grid grid-cols-1 gap-4 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          publish.mutate();
        }}
      >
        <div>
          <label className="mb-1 block text-xs text-slate-300">Version Name</label>
          <input className="sx-input" value={form.versionName} onChange={(e) => setForm({ ...form, versionName: e.target.value })} required />
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-300">Version Code</label>
          <input type="number" className="sx-input" value={form.versionCode} onChange={(e) => setForm({ ...form, versionCode: Number(e.target.value) })} required />
        </div>
        <div className="md:col-span-2">
          <label className="mb-1 block text-xs text-slate-300">HTTPS GitHub Asset URL</label>
          <input className="sx-input font-mono text-xs" value={form.downloadUrl} onChange={(e) => setForm({ ...form, downloadUrl: e.target.value })} required />
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-300">SHA-256 Digest (64 hex chars)</label>
          <input className="sx-input font-mono text-xs" value={form.sha256} onChange={(e) => setForm({ ...form, sha256: e.target.value })} required />
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-300">File Size (bytes)</label>
          <input type="number" className="sx-input" value={form.size} onChange={(e) => setForm({ ...form, size: Number(e.target.value) })} required />
        </div>
        <div className="md:col-span-2">
          <label className="mb-1 block text-xs text-slate-300">Release Notes</label>
          <textarea className="sx-input min-h-[90px]" value={form.releaseNotes} onChange={(e) => setForm({ ...form, releaseNotes: e.target.value })} />
        </div>
        {msg && <div className="md:col-span-2 rounded border border-accent/30 bg-accent/10 p-3 text-xs text-cyan-200">{msg}</div>}
        <div className="md:col-span-2">
          <button type="submit" className="sx-btn-primary" disabled={publish.isPending}>
            Validate & Publish Release Metadata
          </button>
        </div>
      </form>
    </div>
  );
}
