"use client";

import React from "react";
import { getApiBaseUrl } from "@/lib/api";

export default function SettingsPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-white">Settings</h1>
      <div className="sx-card space-y-3 text-sm">
        <div>
          <div className="text-xs text-slate-400">Configured API Base URL</div>
          <div className="font-mono text-white">{getApiBaseUrl()}/api/v1</div>
        </div>
        <div>
          <div className="text-xs text-slate-400">Password Rotation</div>
          <div className="text-xs text-slate-300">
            Run <code className="text-accent">npm run init-admin</code> on the server host, update <code>ADMIN_PASSWORD_HASH</code> in your private environment, restart the API, and click <strong>Invalidate All Sessions</strong> under Security.
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-400">Architecture</div>
          <div className="text-xs text-emerald-300">Database-Free • JSON + Google Drive + GitHub Releases</div>
        </div>
      </div>
    </div>
  );
}
