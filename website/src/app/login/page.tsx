"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, Lock, ShieldCheck } from "lucide-react";
import { apiRequest, ApiError, setCsrfToken } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ csrfToken: string }>("/admin/login", {
        method: "POST",
        body: JSON.stringify({ username, password, totpCode: totpCode.trim() || undefined })
      });
      setCsrfToken(res.csrfToken);
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to reach SONARIX API.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-matte px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-line bg-graphite p-8 shadow-2xl shadow-black/50">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-deckA via-accent to-deckB">
            <Activity className="h-6 w-6 text-matte" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-wider text-white">SONARIX PLAYER</h1>
            <p className="text-xs text-slate-400">Private Administrator Console</p>
          </div>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300" htmlFor="username">
              Username
            </label>
            <input
              id="username"
              className="sx-input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              type="password"
              className="sx-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="Enter administrator password"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300" htmlFor="totp">
              2FA Code <span className="text-slate-500">(if enabled)</span>
            </label>
            <input
              id="totp"
              className="sx-input font-mono tracking-widest"
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              placeholder="123456"
              inputMode="numeric"
              maxLength={6}
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          <button type="submit" disabled={loading} className="sx-btn-primary w-full py-2.5">
            <Lock className="h-4 w-4" />
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <div className="mt-6 flex items-start gap-2 rounded-lg border border-line bg-panel/60 p-3 text-[11px] text-slate-400">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <span>
            Authenticated with Argon2id + signed HttpOnly SameSite cookies + CSRF protection.
            Zero databases are configured or required.
          </span>
        </div>
      </div>
    </div>
  );
}
