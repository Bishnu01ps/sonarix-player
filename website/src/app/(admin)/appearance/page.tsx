"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";

export default function AppearancePage() {
  const { data } = useQuery({
    queryKey: ["admin-config"],
    queryFn: () =>
      apiRequest<{
        draft: {
          branding: {
            appTitle: string;
            welcomeText: string;
            deckAColor: string;
            deckBColor: string;
            accentColor: string;
            backgroundColor: string;
            surfaceColor: string;
          };
        };
      }>("/admin/config")
  });

  const b = data?.draft.branding;
  const swatches = [
    { label: "Deck A", value: b?.deckAColor ?? "#1E90FF" },
    { label: "Deck B", value: b?.deckBColor ?? "#FF7A18" },
    { label: "Accent", value: b?.accentColor ?? "#00D4FF" },
    { label: "Background", value: b?.backgroundColor ?? "#0B0D10" },
    { label: "Surface", value: b?.surfaceColor ?? "#151920" }
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-white">Appearance & Branding</h1>
        <p className="text-xs text-slate-400">Preview active console colors published via Remote Config (no APK rebuild needed).</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {swatches.map((s) => (
          <div key={s.label} className="sx-card p-3">
            <div className="h-16 rounded-lg border border-white/10" style={{ backgroundColor: s.value }} />
            <div className="mt-2 text-xs font-medium text-white">{s.label}</div>
            <div className="font-mono text-[11px] text-slate-400">{s.value}</div>
          </div>
        ))}
      </div>
      <div className="sx-card space-y-1">
        <div className="text-xs text-slate-400">App Title</div>
        <div className="text-lg font-bold text-white">{b?.appTitle ?? "SONARIX"}</div>
        <div className="text-xs text-slate-400 pt-2">Welcome Text</div>
        <div className="text-sm text-slate-200">{b?.welcomeText ?? "Offline-ready live DJ performance console"}</div>
      </div>
    </div>
  );
}
