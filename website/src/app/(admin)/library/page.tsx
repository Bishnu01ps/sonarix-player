"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, CheckCircle2, Search, Trash2 } from "lucide-react";
import { apiRequest, formatBytes } from "@/lib/api";

interface Song {
  id: string;
  title: string;
  artist: string;
  categoryIds: string[];
  bpm?: number | null;
  camelotKey?: string | null;
  format: string;
  size: number;
  contentVersion: number;
  status: string;
}

export default function LibraryPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["admin-songs"],
    queryFn: () => apiRequest<{ revision: number; publishedRevision: number; songs: Song[] }>("/admin/songs")
  });

  const patchStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiRequest(`/admin/songs/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-songs"] })
  });

  const deleteSong = useMutation({
    mutationFn: ({ id, permanent }: { id: string; permanent: boolean }) =>
      apiRequest(`/admin/songs/${id}?permanent=${permanent}&confirm=${permanent}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-songs"] })
  });

  const songs = (data?.songs ?? []).filter(
    (s) =>
      s.title.toLowerCase().includes(search.toLowerCase()) ||
      s.artist.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold text-white">Music Library</h1>
          <p className="text-xs text-slate-400">
            Draft Rev #{data?.revision ?? 0} • Published Rev #{data?.publishedRevision ?? 0}
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            className="sx-input pl-9"
            placeholder="Search tracks or artists..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="sx-card overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-line bg-panel/60 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">Track</th>
              <th className="px-4 py-3">BPM / Key</th>
              <th className="px-4 py-3">Format / Size</th>
              <th className="px-4 py-3">Ver</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {isLoading && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                  Loading tracks...
                </td>
              </tr>
            )}
            {!isLoading && songs.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  No tracks found. Upload authorized audio in Upload Music.
                </td>
              </tr>
            )}
            {songs.map((s) => (
              <tr key={s.id} className="hover:bg-panel/40">
                <td className="px-4 py-3">
                  <div className="font-medium text-white">{s.title}</div>
                  <div className="text-xs text-slate-400">{s.artist}</div>
                </td>
                <td className="px-4 py-3 font-mono text-xs text-slate-300">
                  {s.bpm ? `${s.bpm} BPM` : "—"} / {s.camelotKey ?? "—"}
                </td>
                <td className="px-4 py-3 text-xs text-slate-300">
                  {s.format.toUpperCase()} • {formatBytes(s.size)}
                </td>
                <td className="px-4 py-3 font-mono text-xs text-slate-400">v{s.contentVersion}</td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-medium uppercase ${
                      s.status === "published"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : s.status === "archived"
                          ? "bg-slate-600/30 text-slate-400"
                          : "bg-deckB/20 text-orange-300"
                    }`}
                  >
                    {s.status}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex gap-1">
                    {s.status !== "published" && (
                      <button
                        className="sx-btn-secondary px-2 py-1 text-xs"
                        onClick={() => patchStatus.mutate({ id: s.id, status: "published" })}
                        title="Mark published for next revision"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      </button>
                    )}
                    <button
                      className="sx-btn-secondary px-2 py-1 text-xs"
                      onClick={() => deleteSong.mutate({ id: s.id, permanent: false })}
                      title="Archive track"
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </button>
                    <button
                      className="sx-btn-danger px-2 py-1 text-xs"
                      onClick={() => {
                        if (window.confirm(`Permanently delete managed audio file for "${s.title}"?`)) {
                          deleteSong.mutate({ id: s.id, permanent: true });
                        }
                      }}
                      title="Permanent delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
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
