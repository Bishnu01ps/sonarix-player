"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { apiRequest, setCsrfToken } from "@/lib/api";

export default function SecurityPage() {
  const router = useRouter();
  const [status, setStatus] = useState<string | null>(null);

  async function invalidateAll() {
    if (!window.confirm("Invalidate all active administrator sessions immediately?")) return;
    await apiRequest("/admin/sessions/invalidate-all", { method: "POST" });
    setCsrfToken(null);
    setStatus("All sessions invalidated.");
    router.push("/login");
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-white">Security</h1>
      <div className="sx-card space-y-3 text-sm text-slate-300">
        <div className="flex items-center gap-2 font-semibold text-emerald-300">
          <ShieldCheck className="h-5 w-5" /> Database-Free Security Posture
        </div>
        <ul className="list-disc space-y-1 pl-5 text-xs text-slate-400">
          <li>Administrator passwords verified using native Argon2id PHC hashes (never stored in plaintext).</li>
          <li>Sessions use signed HttpOnly, SameSite=Strict cookies with CSRF double-submit verification.</li>
          <li>Google Drive OAuth refresh tokens are encrypted with AES-256-GCM inside server-private JSON files.</li>
          <li>No cloud or embedded database credentials, ORMs, SQLite, or Room dependencies exist anywhere.</li>
        </ul>
      </div>
      <div className="sx-card flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-semibold text-white">Emergency Session Revocation</div>
          <div className="text-xs text-slate-400">Forces every signed-in browser tab to re-authenticate immediately.</div>
        </div>
        <button className="sx-btn-danger" onClick={invalidateAll}>
          <ShieldAlert className="h-4 w-4" /> Invalidate All Sessions
        </button>
      </div>
      {status && <div className="text-xs text-accent">{status}</div>}
    </div>
  );
}
