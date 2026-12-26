"use client";

import React, { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest, ApiError } from "@/lib/api";

export default function RemoteConfigPage() {
  const qc = useQueryClient();
  const [jsonText, setJsonText] = useState("");
  const [status, setStatus] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["admin-config"],
    queryFn: () => apiRequest<{ draft: Record<string, unknown>; publishedRevision: number }>("/admin/config")
  });

  useEffect(() => {
    if (data?.draft && !jsonText) {
      setJsonText(JSON.stringify(data.draft, null, 2));
    }
  }, [data, jsonText]);

  const publish = useMutation({
    mutationFn: () =>
      apiRequest("/admin/config/publish", {
        method: "POST",
        body: JSON.stringify({
          settings: JSON.parse(jsonText),
          expectedRevision: data?.publishedRevision ?? 0
        })
      }),
    onSuccess: () => {
      setStatus("Remote configuration validated and published atomically.");
      qc.invalidateQueries({ queryKey: ["admin-config"] });
    },
    onError: (err) => setStatus(err instanceof ApiError ? err.message : "Invalid JSON or conflict.")
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-white">Remote Configuration</h1>
          <p className="text-xs text-slate-400">
            Strict allowlist of typed fields only (no scripts, DEX, or native code). Published Rev #{data?.publishedRevision ?? 0}.
          </p>
        </div>
        <button className="sx-btn-primary" onClick={() => publish.mutate()} disabled={publish.isPending}>
          Validate & Publish
        </button>
      </div>
      {status && <div className="rounded-lg border border-accent/30 bg-accent/10 p-3 text-xs text-cyan-200">{status}</div>}
      <textarea
        className="sx-input min-h-[460px] font-mono text-xs leading-relaxed"
        value={jsonText}
        onChange={(e) => setJsonText(e.target.value)}
        spellCheck={false}
      />
    </div>
  );
}
