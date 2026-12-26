"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";

export default function SamplersPage() {
  const { data } = useQuery({
    queryKey: ["admin-samples"],
    queryFn: () =>
      apiRequest<{
        banks: Array<{
          id: string;
          name: string;
          description?: string;
          pads: Array<{ index: number; label: string; triggerMode: string; color: string; sampleId?: string | null }>;
        }>;
      }>("/admin/samples")
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-white">Sampler Banks</h1>
        <p className="text-xs text-slate-400">
          Manage 16-pad sample banks synced to Android. New DSP algorithms require a signed APK release.
        </p>
      </div>
      {(data?.banks ?? []).map((bank) => (
        <div key={bank.id} className="sx-card space-y-4">
          <div>
            <h2 className="font-semibold text-white">{bank.name}</h2>
            <p className="text-xs text-slate-400">{bank.description}</p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {Array.from({ length: 16 }).map((_, idx) => {
              const pad = bank.pads.find((p) => p.index === idx);
              return (
                <div
                  key={idx}
                  className="rounded-lg border border-line bg-panel p-3"
                  style={pad ? { borderColor: `${pad.color}88` } : undefined}
                >
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span>PAD {idx + 1}</span>
                    <span>{pad?.triggerMode ?? "empty"}</span>
                  </div>
                  <div className="mt-1 text-sm font-semibold text-white">{pad?.label ?? "Unassigned"}</div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
