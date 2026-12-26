"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";

export default function LogsPage() {
  const [category, setCategory] = useState("");
  const { data } = useQuery({
    queryKey: ["admin-logs", category],
    queryFn: () =>
      apiRequest<{ logs: Array<{ id: string; ts: string; level: string; category: string; actor: string; action: string; detail?: Record<string, unknown> }> }>(
        `/admin/logs?limit=150${category ? `&category=${category}` : ""}`
      )
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-white">Activity Logs</h1>
        <select className="sx-input w-48" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          <option value="auth">auth</option>
          <option value="drive">drive</option>
          <option value="upload">upload</option>
          <option value="publish">publish</option>
          <option value="device">device</option>
          <option value="release">release</option>
          <option value="security">security</option>
        </select>
      </div>
      <div className="sx-card overflow-x-auto p-0">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="border-b border-line bg-panel/60 uppercase text-slate-400">
            <tr>
              <th className="px-4 py-2.5">Timestamp</th>
              <th className="px-4 py-2.5">Level</th>
              <th className="px-4 py-2.5">Category</th>
              <th className="px-4 py-2.5">Actor</th>
              <th className="px-4 py-2.5">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line font-mono">
            {(data?.logs ?? []).map((l) => (
              <tr key={l.id}>
                <td className="px-4 py-2 text-slate-400">{new Date(l.ts).toLocaleString()}</td>
                <td className={`px-4 py-2 ${l.level === "error" ? "text-red-400" : l.level === "warn" ? "text-orange-300" : "text-emerald-300"}`}>
                  {l.level}
                </td>
                <td className="px-4 py-2 text-slate-300">{l.category}</td>
                <td className="px-4 py-2 text-slate-300">{l.actor}</td>
                <td className="px-4 py-2 text-accent">{l.action}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
