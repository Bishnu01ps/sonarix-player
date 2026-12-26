"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Cloud, Unplug } from "lucide-react";
import { apiRequest, ApiError, formatBytes } from "@/lib/api";

interface DriveStatus {
  configured: boolean;
  connected: boolean;
  activeProvider: string;
  rootFolderName: string;
  scope: string;
  quota: { usedBytes: number | null; limitBytes: number | null; freeBytes: number | null; accountEmail: string | null } | null;
}

export default function DrivePage() {
  const qc = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const { data } = useQuery({
    queryKey: ["drive-status"],
    queryFn: () => apiRequest<DriveStatus>("/admin/drive/status")
  });

  const connect = useMutation({
    mutationFn: () => apiRequest<{ authUrl: string }>("/admin/drive/connect", { method: "POST" }),
    onSuccess: (res) => {
      window.location.href = res.authUrl;
    },
    onError: (err) => setMessage(err instanceof ApiError ? err.message : "Unable to start Google OAuth.")
  });

  const disconnect = useMutation({
    mutationFn: () => apiRequest<{ note: string }>("/admin/drive/disconnect", { method: "POST" }),
    onSuccess: (res) => {
      setMessage(res.note);
      qc.invalidateQueries({ queryKey: ["drive-status"] });
    }
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-white">Google Drive Storage</h1>
        <p className="text-xs text-slate-400">
          Least-privilege OAuth 2.0 integration ({data?.scope ?? "https://www.googleapis.com/auth/drive.file"}). Refresh tokens are AES-256-GCM encrypted server-side.
        </p>
      </div>

      <div className="sx-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Cloud className={`h-8 w-8 ${data?.connected ? "text-emerald-400" : "text-slate-500"}`} />
            <div>
              <div className="font-semibold text-white">
                {data?.connected ? "Connected" : data?.configured ? "Configured — Ready to Connect" : "Not Configured (Using Local Storage)"}
              </div>
              <div className="text-xs text-slate-400">
                Active Provider: {data?.activeProvider ?? "local"} • Folder: {data?.rootFolderName ?? "SONARIX PLAYER"}
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            {!data?.connected ? (
              <button className="sx-btn-primary" onClick={() => connect.mutate()} disabled={connect.isPending}>
                Connect Google Drive
              </button>
            ) : (
              <button className="sx-btn-danger" onClick={() => disconnect.mutate()} disabled={disconnect.isPending}>
                <Unplug className="h-4 w-4" /> Disconnect (Keep Files)
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-line pt-4 text-xs sm:grid-cols-3">
          <div>
            <div className="text-slate-500">Account</div>
            <div className="mt-0.5 text-white">{data?.quota?.accountEmail ?? "Unavailable"}</div>
          </div>
          <div>
            <div className="text-slate-500">Used</div>
            <div className="mt-0.5 text-white">{formatBytes(data?.quota?.usedBytes)}</div>
          </div>
          <div>
            <div className="text-slate-500">Available</div>
            <div className="mt-0.5 text-white">{formatBytes(data?.quota?.freeBytes)}</div>
          </div>
        </div>

        {message && <div className="rounded-lg border border-accent/30 bg-accent/10 p-3 text-xs text-cyan-200">{message}</div>}
      </div>
    </div>
  );
}
