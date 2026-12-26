"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, UploadCloud, XCircle } from "lucide-react";
import { apiRequest, computeSha256Hex, formatBytes, getApiBaseUrl, getCsrfToken } from "@/lib/api";

interface UploadItem {
  id: string;
  file: File;
  progress: number;
  status: "queued" | "hashing" | "uploading" | "completed" | "duplicate" | "error";
  error?: string;
}

const CHUNK_SIZE = 2 * 1024 * 1024; // 2 MiB resumable chunks

export default function UploadPage() {
  const [items, setItems] = useState<UploadItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState("cat-edm-songs");
  const { data: catData } = useQuery({
    queryKey: ["admin-categories"],
    queryFn: () => apiRequest<{ categories: Array<{ id: string; name: string }> }>("/admin/categories")
  });

  function updateItem(id: string, patch: Partial<UploadItem>) {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }

  async function processFile(item: UploadItem) {
    try {
      updateItem(item.id, { status: "hashing", progress: 5 });
      const sha256 = await computeSha256Hex(item.file);
      const init = await apiRequest<{ uploadId: string; duplicateSongId: string | null }>("/admin/uploads", {
        method: "POST",
        body: JSON.stringify({
          fileName: item.file.name,
          totalSize: item.file.size,
          expectedSha256: sha256,
          categoryIds: [selectedCategory]
        })
      });
      if (init.duplicateSongId) {
        updateItem(item.id, { status: "duplicate", progress: 100 });
        return;
      }
      updateItem(item.id, { status: "uploading", progress: 10 });
      let offset = 0;
      while (offset < item.file.size) {
        const end = Math.min(offset + CHUNK_SIZE, item.file.size);
        const slice = item.file.slice(offset, end);
        const res = await fetch(`${getApiBaseUrl()}/api/v1/admin/uploads/resume?uploadId=${encodeURIComponent(init.uploadId)}`, {
          method: "POST",
          credentials: "include",
          headers: {
            "X-CSRF-Token": getCsrfToken(),
            "X-Upload-Offset": String(offset)
          },
          body: slice
        });
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody?.error?.message ?? `Chunk failed (${res.status})`);
        }
        offset = end;
        updateItem(item.id, { progress: Math.round((offset / item.file.size) * 100) });
      }
      updateItem(item.id, { status: "completed", progress: 100 });
    } catch (err) {
      updateItem(item.id, { status: "error", error: err instanceof Error ? err.message : "Upload failed" });
    }
  }

  function enqueueFiles(fileList: FileList | null) {
    if (!fileList) return;
    const next: UploadItem[] = Array.from(fileList).map((file) => ({
      id: `${file.name}-${file.size}-${Math.random()}`,
      file,
      progress: 0,
      status: "queued"
    }));
    setItems((prev) => [...next, ...prev]);
    for (const item of next) {
      void processFile(item);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-white">Upload Music</h1>
        <p className="text-xs text-slate-400">
          Resumable chunked uploads with client-side SHA-256 verification and automatic duplicate detection.
        </p>
      </div>

      <div className="sx-card space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-medium text-slate-300" htmlFor="target-cat">
            Target Category:
          </label>
          <select
            id="target-cat"
            className="sx-input w-64"
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
          >
            {(catData?.categories ?? [
              { id: "cat-edm-songs", name: "EDM Songs" },
              { id: "cat-sound-check", name: "Sound Check" },
              { id: "cat-drop", name: "Drop" }
            ]).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <label
          className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-line bg-panel/40 p-10 text-center transition hover:border-accent"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            enqueueFiles(e.dataTransfer.files);
          }}
        >
          <UploadCloud className="mb-3 h-10 w-10 text-accent" />
          <div className="text-sm font-medium text-white">Drop authorized audio files here or click to browse</div>
          <div className="mt-1 text-xs text-slate-400">MP3, WAV, FLAC, AAC, M4A, OGG, Opus, AIFF</div>
          <input type="file" multiple accept="audio/*" className="hidden" onChange={(e) => enqueueFiles(e.target.files)} />
        </label>
      </div>

      {items.length > 0 && (
        <div className="sx-card space-y-3">
          <h2 className="text-sm font-semibold text-white">Transfer Queue</h2>
          {items.map((it) => (
            <div key={it.id} className="rounded-lg border border-line bg-panel/60 p-3">
              <div className="flex items-center justify-between text-sm">
                <span className="truncate font-medium text-white">{it.file.name}</span>
                <span className="ml-2 flex items-center gap-1.5 text-xs text-slate-400">
                  {it.status === "completed" && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                  {it.status === "error" && <XCircle className="h-4 w-4 text-red-400" />}
                  {it.status.toUpperCase()} • {formatBytes(it.file.size)}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-matte">
                <div
                  className={`h-full transition-all ${it.status === "error" ? "bg-red-500" : "bg-accent"}`}
                  style={{ width: `${it.progress}%` }}
                />
              </div>
              {it.error && <div className="mt-1.5 text-xs text-red-300">{it.error}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
