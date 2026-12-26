"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { apiRequest } from "@/lib/api";

interface Category {
  id: string;
  name: string;
  color?: string;
  order: number;
  visible: boolean;
  archived: boolean;
  isDefaultSeed?: boolean;
}

export default function CategoriesPage() {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [color, setColor] = useState("#00D4FF");

  const { data } = useQuery({
    queryKey: ["admin-categories"],
    queryFn: () => apiRequest<{ categories: Category[] }>("/admin/categories")
  });

  const addMutation = useMutation({
    mutationFn: () => apiRequest("/admin/categories", { method: "POST", body: JSON.stringify({ name, color }) }),
    onSuccess: () => {
      setName("");
      qc.invalidateQueries({ queryKey: ["admin-categories"] });
    }
  });

  const toggleVis = useMutation({
    mutationFn: (c: Category) =>
      apiRequest(`/admin/categories/${c.id}`, { method: "PATCH", body: JSON.stringify({ visible: !c.visible }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-categories"] })
  });

  const delMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/admin/categories/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-categories"] })
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-white">Dynamic Categories</h1>
        <p className="text-xs text-slate-400">
          Exactly three default categories are seeded on first initialization. Every change is driven by JSON without rebuilding the APK.
        </p>
      </div>

      <form
        className="sx-card flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) addMutation.mutate();
        }}
      >
        <div className="min-w-[220px] flex-1">
          <label className="mb-1 block text-xs text-slate-300">New Category Name</label>
          <input className="sx-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Festival Sets" required />
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-300">Accent</label>
          <input type="color" className="h-9 w-16 rounded border border-line bg-panel p-1" value={color} onChange={(e) => setColor(e.target.value)} />
        </div>
        <button className="sx-btn-primary" type="submit" disabled={addMutation.isPending}>
          <Plus className="h-4 w-4" /> Add Category
        </button>
      </form>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {(data?.categories ?? [])
          .sort((a, b) => a.order - b.order)
          .map((c) => (
            <div key={c.id} className="sx-card flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-8 w-2 rounded-full" style={{ backgroundColor: c.color ?? "#00D4FF" }} />
                <div>
                  <div className="font-medium text-white">{c.name}</div>
                  <div className="text-[11px] text-slate-400">
                    Order #{c.order} • {c.isDefaultSeed ? "Default seed" : "Custom"} • {c.visible ? "Visible" : "Hidden"}
                  </div>
                </div>
              </div>
              <div className="flex gap-1">
                <button className="sx-btn-secondary px-2 py-1.5" onClick={() => toggleVis.mutate(c)} title="Toggle visibility">
                  {c.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 text-slate-500" />}
                </button>
                <button className="sx-btn-danger px-2 py-1.5" onClick={() => delMutation.mutate(c.id)} title="Delete category">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
      </div>
    </div>
  );
}
