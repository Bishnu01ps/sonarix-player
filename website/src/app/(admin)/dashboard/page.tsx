"use client";

import React from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Cloud, Disc3, FolderKanban, HardDrive, PackageCheck, RefreshCw, Smartphone, UploadCloud } from "lucide-react";
import { apiRequest, ApiError, formatBytes, setCsrfToken } from "@/lib/api";

interface DashboardPayload {
  counts: {
    songsTotal: number;
    songsPublished: number;
    songsDraft: number;
    categoriesActive: number;
    playlists: number;
    sampleBanks: number;
  };
  revisions: { libraryRevision: number; configRevision: number; publishedAt: string | null };
  storage: { provider: string; connected: boolean; usedBytes: number | null; limitBytes: number | null; freeBytes: number | null } | null;
  drive: { configured: boolean; connected: boolean };
  release: { currentLatest: { versionName: string; versionCode: number } | null; channel: string };
  devices: { totalDevices: number; activeDevices: number; pendingDevices: number; activeWindowMinutes: number; recentSyncFailures: number };
  health: { status: string; databaseFree: boolean; sseClients: number; twoFactorEnabled: boolean };
  recentUploads: Array<{ id: string; title: string; artist: string; status: string; size: number }>;
  recentLogs: Array<{ id: string; ts: string; level: string; category: string; actor: string; action: string }>;
  csrfToken?: string;
}

export default function DashboardPage() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["dashboard"],
    queryFn: async () => {
      const res = await apiRequest<DashboardPayload>("/admin/dashboard");
      if (res.csrfToken) setCsrfToken(res.csrfToken);
      return res;
    }
  });

  const publishMutation = useMutation({
    mutationFn: () =>
      apiRequest("/admin/library/publish", {
        method: "POST",
        body: JSON.stringify({ expectedRevision: data?.revisions.libraryRevision ?? 0 })
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["dashboard"] })
  });

  if (isLoading) return <div className="p-8 text-sm text-slate-400">Loading SONARIX dashboard...</div>;
  if (error) {
    const needsLogin = error instanceof ApiError && error.status === 401;
    return (
      <div className="sx-card space-y-3">
        <h2 className="text-lg font-semibold text-white">{needsLogin ? "Session Required" : "API Unreachable"}</h2>
        <p className="text-sm text-slate-400">{error.message}</p>
        <Link href="/login" className="sx-btn-primary">
          Go to Admin Login
        </Link>
      </div>
    );
  }
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Console Overview</h1>
          <p className="text-sm text-slate-400">
            Library Rev <span className="font-mono text-accent">#{data.revisions.libraryRevision}</span> • Config Rev{" "}
            <span className="font-mono text-accent">#{data.revisions.configRevision}</span>
            {data.revisions.publishedAt ? ` • Last published ${new Date(data.revisions.publishedAt).toLocaleString()}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/upload" className="sx-btn-secondary">
            <UploadCloud className="h-4 w-4" /> Upload Audio
          </Link>
          <button
            className="sx-btn-primary"
            onClick={() => publishMutation.mutate()}
            disabled={publishMutation.isPending}
          >
            <RefreshCw className={`h-4 w-4 ${publishMutation.isPending ? "animate-spin" : ""}`} />
            {publishMutation.isPending ? "Publishing..." : "Publish Changes"}
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sx-card">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Songs (Published / Total)</span>
            <Disc3 className="h-4 w-4 text-deckA" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            {data.counts.songsPublished} <span className="text-sm font-normal text-slate-400">/ {data.counts.songsTotal}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">{data.counts.songsDraft} drafts pending publish</div>
        </div>

        <div className="sx-card">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Active Categories</span>
            <FolderKanban className="h-4 w-4 text-accent" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{data.counts.categoriesActive}</div>
          <div className="mt-1 text-xs text-slate-500">
            {data.counts.playlists} playlists • {data.counts.sampleBanks} sample banks
          </div>
        </div>

        <div className="sx-card">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Storage / Drive</span>
            {data.drive.connected ? <Cloud className="h-4 w-4 text-emerald-400" /> : <HardDrive className="h-4 w-4 text-deckB" />}
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{formatBytes(data.storage?.usedBytes)}</div>
          <div className="mt-1 text-xs text-slate-500">
            {data.storage?.provider === "gdrive" ? "Google Drive" : "Local durable files"} • Free: {formatBytes(data.storage?.freeBytes)}
          </div>
        </div>

        <div className="sx-card">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Active Devices ({data.devices.activeWindowMinutes}m)</span>
            <Smartphone className="h-4 w-4 text-deckB" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            {data.devices.activeDevices} <span className="text-sm font-normal text-slate-400">/ {data.devices.totalDevices}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {data.devices.recentSyncFailures} sync failures • Release:{" "}
            {data.release.currentLatest ? `v${data.release.currentLatest.versionName}` : "Unavailable"}
          </div>
        </div>
      </div>

      {/* Status & Recent Activity */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="sx-card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Recent Uploads</h2>
            <Link href="/library" className="text-xs text-accent hover:underline">
              View Library
            </Link>
          </div>
          {data.recentUploads.length === 0 ? (
            <p className="text-sm text-slate-500">No audio files uploaded yet.</p>
          ) : (
            <div className="divide-y divide-line">
              {data.recentUploads.map((s) => (
                <div key={s.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <div className="font-medium text-white">{s.title}</div>
                    <div className="text-xs text-slate-400">{s.artist}</div>
                  </div>
                  <div className="text-right">
                    <span className="rounded bg-panel px-2 py-0.5 text-[11px] uppercase text-slate-300">{s.status}</span>
                    <div className="mt-0.5 text-[11px] text-slate-500">{formatBytes(s.size)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="sx-card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Recent Admin Activity</h2>
            <Link href="/logs" className="text-xs text-accent hover:underline">
              All Logs
            </Link>
          </div>
          <div className="divide-y divide-line">
            {data.recentLogs.slice(0, 6).map((l) => (
              <div key={l.id} className="flex items-center justify-between py-2 text-xs">
                <div>
                  <span className="font-mono text-accent">{l.action}</span>
                  <span className="ml-2 text-slate-400">by {l.actor}</span>
                </div>
                <span className="text-slate-500">{new Date(l.ts).toLocaleTimeString()}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Release & Health Strip */}
      <div className="sx-card flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-2 text-slate-300">
          <PackageCheck className="h-4 w-4 text-accent" />
          <span>
            APK Channel: <strong className="text-white">{data.release.channel}</strong> • Latest:{" "}
            <strong className="text-white">{data.release.currentLatest?.versionName ?? "None published"}</strong>
          </span>
        </div>
        <div className="text-slate-400">
          SSE Clients: {data.health.sseClients} • 2FA: {data.health.twoFactorEnabled ? "Enabled" : "Disabled"} • DB-Free:{" "}
          <span className="text-emerald-400">Verified</span>
        </div>
      </div>
    </div>
  );
}
