"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";

export default function SyncPage() {
  const qc = useQueryClient();
  const [restoreRev, setRestoreRev] = useState("1");
  const [note, setNote] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["sync-manifest"],
    queryFn: () => apiRequest<Record<string, unknown>>("/sync/manifest")
  });

  const restore = useMutation({
    mutationFn: () => apiRequest(`/admin/backups/${Number(restoreRev)}/restore`, { method: "POST" }),
    onSuccess: () => {
      setNote(`Restored revision ${restoreRev} into a new higher revision.`);
      qc.invalidateQueries({ queryKey: ["sync-manifest"] });
    },
    onError: (err) => setNote(err instanceof Error ? err.message : "Restore failed.")
  });

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold text-white">Synchronization & Backups</h1>
      <div className="sx-card flex flex-wrap items-end gap-3">
        <div>
          <label className="mb-1 block text-xs text-slate-300">Restore Backup Revision #</label>
          <input type="number" min={1} className="sx-input w-40" value={restoreRev} onChange={(e) => setRestoreRev(e.target.value)} />
        </div>
        <button className="sx-btn-secondary" onClick={() => restore.mutate()}>
          Restore to New Higher Revision
        </button>
        {note && <div className="text-xs text-accent">{note}</div>}
      </div>
      <div className="sx-card">
        <h2 className="mb-2 text-sm font-semibold text-white">Active Atomic Manifest Pointer</h2>
        <pre className="overflow-x-auto rounded-lg bg-matte p-4 font-mono text-xs text-slate-300">
          {JSON.stringify(data ?? {}, null, 2)}
        </pre>
      </div>
    </div>
  );
}
