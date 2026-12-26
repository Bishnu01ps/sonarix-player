"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, formatBytes } from "@/lib/api";

export default function StoragePage() {
  const { data } = useQuery({
    queryKey: ["drive-status"],
    queryFn: () =>
      apiRequest<{
        activeProvider: string;
        rootFolderName: string;
        quota: { usedBytes: number | null; limitBytes: number | null; freeBytes: number | null } | null;
      }>("/admin/drive/status")
  });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-white">Storage</h1>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="sx-card">
          <div className="text-xs text-slate-400">Managed Storage Used</div>
          <div className="mt-1 text-2xl font-bold text-white">{formatBytes(data?.quota?.usedBytes)}</div>
        </div>
        <div className="sx-card">
          <div className="text-xs text-slate-400">Available Space</div>
          <div className="mt-1 text-2xl font-bold text-white">{formatBytes(data?.quota?.freeBytes)}</div>
        </div>
        <div className="sx-card">
          <div className="text-xs text-slate-400">Backend Provider</div>
          <div className="mt-1 text-2xl font-bold text-accent uppercase">{data?.activeProvider ?? "local"}</div>
        </div>
      </div>
      <div className="sx-card text-xs text-slate-400">
        Root folder layout: <code className="text-slate-200">{data?.rootFolderName ?? "SONARIX PLAYER"}/</code> containing{" "}
        <code>Music/</code> (EDM Songs, Sound Check, Drop), <code>Samples/</code>, <code>Artwork/</code>,{" "}
        <code>Config/manifest.json</code>, <code>Config/revisions/</code>, and <code>Backups/</code>.
      </div>
    </div>
  );
}
