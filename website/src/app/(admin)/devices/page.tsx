"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, KeyRound, ShieldOff } from "lucide-react";
import { apiRequest } from "@/lib/api";

interface Device {
  deviceId: string;
  deviceModel?: string;
  appVersionName?: string;
  status: string;
  lastSeenAt: string;
  lastLibraryRevision?: number;
}

export default function DevicesPage() {
  const qc = useQueryClient();
  const [issuedCode, setIssuedCode] = useState<{ code: string; expiresAt: string } | null>(null);

  const { data } = useQuery({
    queryKey: ["admin-devices"],
    queryFn: () =>
      apiRequest<{
        metrics: { totalDevices: number; activeDevices: number; pendingDevices: number; revokedDevices: number; activeWindowMinutes: number };
        devices: Device[];
      }>("/admin/devices")
  });

  const approve = useMutation({
    mutationFn: (id: string) => apiRequest(`/admin/devices/${id}/approve`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-devices"] })
  });

  const revoke = useMutation({
    mutationFn: (id: string) => apiRequest(`/admin/devices/${id}/revoke`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-devices"] })
  });

  const createCode = useMutation({
    mutationFn: () => apiRequest<{ code: string; expiresAt: string }>("/admin/activation-codes", { method: "POST", body: JSON.stringify({}) }),
    onSuccess: (res) => setIssuedCode(res)
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Connected Devices</h1>
          <p className="text-xs text-slate-400">
            Active window: {data?.metrics.activeWindowMinutes ?? 60} min. Revoking a device blocks future downloads (already cached offline copies cannot be remotely erased).
          </p>
        </div>
        <button className="sx-btn-primary" onClick={() => createCode.mutate()}>
          <KeyRound className="h-4 w-4" /> Generate Activation Code
        </button>
      </div>

      {issuedCode && (
        <div className="sx-card border-accent/50 bg-accent/10">
          <div className="text-xs text-cyan-200">One-time activation code (expires {new Date(issuedCode.expiresAt).toLocaleString()}):</div>
          <div className="mt-1 font-mono text-2xl font-bold tracking-widest text-white">{issuedCode.code}</div>
        </div>
      )}

      <div className="sx-card overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-line bg-panel/60 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">Device UUID</th>
              <th className="px-4 py-3">Model / App</th>
              <th className="px-4 py-3">Lib Rev</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {(data?.devices ?? []).length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  No devices registered yet.
                </td>
              </tr>
            )}
            {(data?.devices ?? []).map((d) => (
              <tr key={d.deviceId}>
                <td className="px-4 py-3 font-mono text-xs text-slate-300">{d.deviceId}</td>
                <td className="px-4 py-3 text-xs text-slate-300">
                  {d.deviceModel ?? "Android"} • v{d.appVersionName ?? "?"}
                </td>
                <td className="px-4 py-3 font-mono text-xs text-slate-400">#{d.lastLibraryRevision ?? 0}</td>
                <td className="px-4 py-3 text-xs uppercase">{d.status}</td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex gap-1">
                    {d.status === "pending" && (
                      <button className="sx-btn-secondary px-2 py-1 text-xs" onClick={() => approve.mutate(d.deviceId)}>
                        <Check className="h-3.5 w-3.5 text-emerald-400" /> Approve
                      </button>
                    )}
                    {d.status !== "revoked" && (
                      <button className="sx-btn-danger px-2 py-1 text-xs" onClick={() => revoke.mutate(d.deviceId)}>
                        <ShieldOff className="h-3.5 w-3.5" /> Revoke
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
