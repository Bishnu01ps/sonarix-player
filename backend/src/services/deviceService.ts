import path from "node:path";
import crypto from "node:crypto";
import type { AppConfig } from "../config.ts";
import { sha256Hex, signToken, verifyToken } from "../crypto/tokens.ts";
import { atomicWriteJson, readJsonFile } from "../storage/jsonFileStore.ts";

export interface DeviceRecord {
  deviceId: string;
  label?: string;
  appVersionName?: string;
  appVersionCode?: number;
  androidVersion?: string;
  deviceModel?: string;
  status: "active" | "pending" | "revoked";
  tokenVersion: number;
  lastSeenAt: string;
  registeredAt: string;
  lastLibraryRevision?: number;
  lastConfigRevision?: number;
  lastSyncStatus?: string;
}

interface ActivationCodeRecord {
  codeHash: string;
  label?: string;
  createdAt: string;
  expiresAt: string;
  usedByDeviceId: string | null;
}

interface DevicesState {
  devices: Record<string, DeviceRecord>;
  activationCodes: ActivationCodeRecord[];
  syncReports: Array<{
    deviceId: string;
    ts: string;
    libraryRevision: number;
    downloadedBytes: number;
    status: string;
    error?: string;
  }>;
}

const MAX_SYNC_REPORTS = 500;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class DeviceService {
  private readonly statePath: string;
  private readonly config: AppConfig;

  constructor(config: AppConfig) {
    this.config = config;
    this.statePath = path.join(config.dataDir, "private", "devices.json");
  }

  private readState(): DevicesState {
    return readJsonFile<DevicesState>(this.statePath, { devices: {}, activationCodes: [], syncReports: [] });
  }

  private writeState(state: DevicesState): void {
    if (state.syncReports.length > MAX_SYNC_REPORTS) {
      state.syncReports = state.syncReports.slice(state.syncReports.length - MAX_SYNC_REPORTS);
    }
    atomicWriteJson(this.statePath, state);
  }

  private issueDeviceToken(record: DeviceRecord): { accessToken: string; expiresInSeconds: number } {
    const nowSec = Math.floor(Date.now() / 1000);
    const ttlSeconds = 24 * 3600;
    const accessToken = signToken(
      {
        sub: record.deviceId,
        typ: "device",
        sid: `${record.deviceId}:v${record.tokenVersion}`,
        iat: nowSec,
        exp: nowSec + ttlSeconds
      },
      this.config.sessionSecret
    );
    return { accessToken, expiresInSeconds: ttlSeconds };
  }

  register(input: {
    deviceId: string;
    label?: string;
    appVersionName?: string;
    appVersionCode?: number;
    androidVersion?: string;
    deviceModel?: string;
    activationCode?: string;
  }): { ok: true; device: DeviceRecord; accessToken?: string; expiresInSeconds?: number } | { ok: false; error: string } {
    if (!UUID_RE.test(input.deviceId)) {
      return { ok: false, error: "deviceId must be a valid random UUID." };
    }
    const state = this.readState();
    const now = new Date().toISOString();
    let record = state.devices[input.deviceId];
    if (record?.status === "revoked") {
      return { ok: false, error: "Device access has been revoked by the administrator." };
    }
    if (!record) {
      let status: DeviceRecord["status"] = "active";
      if (this.config.deviceAccessMode === "admin_approval") status = "pending";
      if (this.config.deviceAccessMode === "activation_required") {
        status = input.activationCode && this.consumeActivationCode(state, input.activationCode, input.deviceId) ? "active" : "pending";
      }
      record = {
        deviceId: input.deviceId,
        label: input.label?.slice(0, 80),
        appVersionName: input.appVersionName?.slice(0, 32),
        appVersionCode: input.appVersionCode,
        androidVersion: input.androidVersion?.slice(0, 32),
        deviceModel: input.deviceModel?.slice(0, 80),
        status,
        tokenVersion: 1,
        registeredAt: now,
        lastSeenAt: now
      };
      state.devices[input.deviceId] = record;
    } else {
      record.lastSeenAt = now;
      if (input.appVersionName) record.appVersionName = input.appVersionName.slice(0, 32);
      if (input.appVersionCode) record.appVersionCode = input.appVersionCode;
      if (input.deviceModel) record.deviceModel = input.deviceModel.slice(0, 80);
    }
    this.writeState(state);
    if (record.status === "active") {
      const tok = this.issueDeviceToken(record);
      return { ok: true, device: record, ...tok };
    }
    return { ok: true, device: record };
  }

  private consumeActivationCode(state: DevicesState, code: string, deviceId: string): boolean {
    const hash = sha256Hex(code.trim().toUpperCase());
    const now = Date.now();
    const match = state.activationCodes.find(
      (c) => !c.usedByDeviceId && c.codeHash === hash && Date.parse(c.expiresAt) > now
    );
    if (!match) return false;
    match.usedByDeviceId = deviceId;
    return true;
  }

  createActivationCode(label?: string, validHours = 48): { code: string; expiresAt: string } {
    const raw = crypto.randomBytes(6).toString("hex").toUpperCase();
    const code = `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
    const expiresAt = new Date(Date.now() + validHours * 3600_000).toISOString();
    const state = this.readState();
    state.activationCodes.push({
      codeHash: sha256Hex(code),
      label: label?.slice(0, 80),
      createdAt: new Date().toISOString(),
      expiresAt,
      usedByDeviceId: null
    });
    this.writeState(state);
    return { code, expiresAt };
  }

  activate(deviceId: string, code: string): { ok: true; device: DeviceRecord; accessToken: string; expiresInSeconds: number } | { ok: false; error: string } {
    const state = this.readState();
    const record = state.devices[deviceId];
    if (!record) return { ok: false, error: "Device not registered." };
    if (record.status === "revoked") return { ok: false, error: "Device is revoked." };
    if (!this.consumeActivationCode(state, code, deviceId)) {
      return { ok: false, error: "Invalid, used, or expired activation code." };
    }
    record.status = "active";
    record.lastSeenAt = new Date().toISOString();
    this.writeState(state);
    return { ok: true, device: record, ...this.issueDeviceToken(record) };
  }

  verifyDeviceToken(token: string | null | undefined): DeviceRecord | null {
    if (!token) return null;
    const payload = verifyToken(token, this.config.sessionSecret, "device");
    if (!payload) return null;
    const state = this.readState();
    const rec = state.devices[payload.sub];
    if (!rec || rec.status !== "active") return null;
    if (payload.sid !== `${rec.deviceId}:v${rec.tokenVersion}`) return null;
    return rec;
  }

  refreshToken(token: string): { ok: true; accessToken: string; expiresInSeconds: number } | { ok: false; error: string } {
    const rec = this.verifyDeviceToken(token);
    if (!rec) return { ok: false, error: "Invalid or revoked device token." };
    const state = this.readState();
    state.devices[rec.deviceId].lastSeenAt = new Date().toISOString();
    this.writeState(state);
    return { ok: true, ...this.issueDeviceToken(rec) };
  }

  heartbeat(deviceId: string, info: { lastLibraryRevision?: number; lastConfigRevision?: number; appVersionCode?: number }): void {
    const state = this.readState();
    const rec = state.devices[deviceId];
    if (!rec) return;
    rec.lastSeenAt = new Date().toISOString();
    if (info.lastLibraryRevision !== undefined) rec.lastLibraryRevision = info.lastLibraryRevision;
    if (info.lastConfigRevision !== undefined) rec.lastConfigRevision = info.lastConfigRevision;
    if (info.appVersionCode !== undefined) rec.appVersionCode = info.appVersionCode;
    this.writeState(state);
  }

  recordSyncStatus(deviceId: string, report: { libraryRevision: number; downloadedBytes: number; status: string; error?: string }): void {
    const state = this.readState();
    const rec = state.devices[deviceId];
    if (rec) {
      rec.lastSeenAt = new Date().toISOString();
      rec.lastLibraryRevision = report.libraryRevision;
      rec.lastSyncStatus = report.status;
    }
    state.syncReports.push({
      deviceId,
      ts: new Date().toISOString(),
      libraryRevision: report.libraryRevision,
      downloadedBytes: Math.max(0, report.downloadedBytes),
      status: report.status.slice(0, 40),
      error: report.error?.slice(0, 300)
    });
    this.writeState(state);
  }

  approveDevice(deviceId: string): DeviceRecord | null {
    const state = this.readState();
    const rec = state.devices[deviceId];
    if (!rec) return null;
    rec.status = "active";
    this.writeState(state);
    return rec;
  }

  revokeDevice(deviceId: string): DeviceRecord | null {
    const state = this.readState();
    const rec = state.devices[deviceId];
    if (!rec) return null;
    rec.status = "revoked";
    rec.tokenVersion += 1; // Immediately invalidates all issued tokens
    this.writeState(state);
    return rec;
  }

  listDevices(): DeviceRecord[] {
    return Object.values(this.readState().devices).sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
  }

  getMetrics(): { totalDevices: number; activeDevices: number; pendingDevices: number; revokedDevices: number; activeWindowMinutes: number; recentSyncFailures: number } {
    const state = this.readState();
    const devices = Object.values(state.devices);
    const cutoffMs = Date.now() - this.config.activeDeviceWindowMinutes * 60_000;
    const recentSyncFailures = state.syncReports.filter((r) => r.status !== "ok" && Date.parse(r.ts) >= cutoffMs).length;
    return {
      totalDevices: devices.length,
      activeDevices: devices.filter((d) => d.status === "active" && Date.parse(d.lastSeenAt) >= cutoffMs).length,
      pendingDevices: devices.filter((d) => d.status === "pending").length,
      revokedDevices: devices.filter((d) => d.status === "revoked").length,
      activeWindowMinutes: this.config.activeDeviceWindowMinutes,
      recentSyncFailures
    };
  }

  listSyncReports(limit = 50) {
    const reports = this.readState().syncReports;
    return reports.slice(Math.max(0, reports.length - limit)).reverse();
  }
}
