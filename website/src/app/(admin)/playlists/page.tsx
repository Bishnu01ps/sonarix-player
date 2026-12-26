"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ListMusic, Plus } from "lucide-react";
import { apiRequest } from "@/lib/api";

export default function PlaylistsPage() {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const { data } = useQuery({
    queryKey: ["admin-playlists"],
    queryFn: () => apiRequest<{ playlists: Array<{ id: string; name: string; songIds: string[]; visible: boolean }> }>("/admin/playlists")
  });
  const add = useMutation({
    mutationFn: () => apiRequest("/admin/playlists", { method: "POST", body: JSON.stringify({ name, songIds: [] }) }),
    onSuccess: () => {
      setName("");
      qc.invalidateQueries({ queryKey: ["admin-playlists"] });
    }
  });

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold text-white">Playlists</h1>
      <form
        className="sx-card flex flex-wrap gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) add.mutate();
        }}
      >
        <input className="sx-input min-w-[220px] flex-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="New playlist name" required />
        <button className="sx-btn-primary" type="submit">
          <Plus className="h-4 w-4" /> Create Playlist
        </button>
      </form>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {(data?.playlists ?? []).map((p) => (
          <div key={p.id} className="sx-card flex items-center justify-between">
            <div className="flex items-center gap-3">
              <ListMusic className="h-5 w-5 text-deckA" />
              <div>
                <div className="font-medium text-white">{p.name}</div>
                <div className="text-xs text-slate-400">{p.songIds.length} tracks • {p.visible ? "Visible" : "Hidden"}</div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
