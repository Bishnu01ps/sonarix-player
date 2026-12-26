"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bell,
  Cloud,
  Disc3,
  FolderKanban,
  Grid,
  HardDrive,
  LayoutDashboard,
  ListMusic,
  LogOut,
  Menu,
  Palette,
  RefreshCw,
  ScrollText,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  UploadCloud,
  PackageCheck,
  X
} from "lucide-react";
import { apiRequest, setCsrfToken } from "@/lib/api";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/library", label: "Music Library", icon: Disc3 },
  { href: "/upload", label: "Upload Music", icon: UploadCloud },
  { href: "/categories", label: "Categories", icon: FolderKanban },
  { href: "/playlists", label: "Playlists", icon: ListMusic },
  { href: "/samplers", label: "Sampler Banks", icon: Grid },
  { href: "/drive", label: "Google Drive", icon: Cloud },
  { href: "/releases", label: "App Releases", icon: PackageCheck },
  { href: "/remote-config", label: "Remote Config", icon: SlidersHorizontal },
  { href: "/appearance", label: "Appearance", icon: Palette },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/devices", label: "Devices", icon: Smartphone },
  { href: "/sync", label: "Synchronization", icon: RefreshCw },
  { href: "/storage", label: "Storage", icon: HardDrive },
  { href: "/logs", label: "Activity Logs", icon: ScrollText },
  { href: "/security", label: "Security", icon: ShieldCheck },
  { href: "/settings", label: "Settings", icon: Settings }
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);

  async function handleLogout() {
    try {
      await apiRequest("/admin/logout", { method: "POST" });
    } catch {
      // Proceed to login even if session already expired
    }
    setCsrfToken(null);
    router.push("/login");
  }

  return (
    <div className="flex min-h-screen bg-matte text-slate-100">
      {/* Mobile overlay */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/70 lg:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-line bg-graphite transition-transform lg:static lg:translate-x-0 ${
          drawerOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-deckA via-accent to-deckB">
              <Activity className="h-4 w-4 text-matte" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-wider text-white">SONARIX PLAYER</div>
              <div className="text-[10px] font-medium uppercase tracking-widest text-accent">
                No-DB Console
              </div>
            </div>
          </div>
          <button
            className="rounded p-1 text-slate-400 hover:bg-panel hover:text-white lg:hidden"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setDrawerOpen(false)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? "border border-accent/40 bg-accent/15 text-accent"
                    : "border border-transparent text-slate-300 hover:bg-panel hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-line p-3">
          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-red-300 transition hover:bg-red-500/15"
          >
            <LogOut className="h-4 w-4" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-matte/90 px-4 py-3 backdrop-blur lg:px-6">
          <div className="flex items-center gap-3">
            <button
              className="rounded-lg border border-line bg-panel p-2 text-slate-200 lg:hidden"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="text-sm font-medium text-slate-400">
              {NAV_ITEMS.find((i) => i.href === pathname)?.label ?? "Admin Console"}
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 font-medium text-emerald-300">
              Database-Free
            </span>
            <span className="hidden rounded-full border border-deckA/40 bg-deckA/15 px-2.5 py-1 text-sky-300 sm:inline">
              v1.0.0
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
