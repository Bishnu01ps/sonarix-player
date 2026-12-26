"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { apiRequest } from "@/lib/api";

export default function NotificationsPage() {
  const { data } = useQuery({
    queryKey: ["announcements"],
    queryFn: () =>
      apiRequest<{ announcements: Array<{ id: string; title: string; message: string; severity: string; createdAt: string }> }>("/announcements")
  });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-white">Notifications & Announcements</h1>
      {(data?.announcements ?? []).length === 0 ? (
        <div className="sx-card text-sm text-slate-400">
          No active announcements. Add announcements inside Remote Configuration and publish.
        </div>
      ) : (
        data?.announcements.map((a) => (
          <div key={a.id} className="sx-card flex items-start gap-3">
            <Bell className="mt-0.5 h-5 w-5 text-accent" />
            <div>
              <div className="font-semibold text-white">{a.title}</div>
              <div className="text-sm text-slate-300">{a.message}</div>
              <div className="mt-1 text-xs text-slate-500">{new Date(a.createdAt).toLocaleString()}</div>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
