import path from "node:path";
import crypto from "node:crypto";
import type { AppConfig } from "../config.ts";
import { verifyPasswordArgon2id } from "../crypto/password.ts";
import { signToken, verifyToken, verifyTotpCode, type SignedPayload } from "../crypto/tokens.ts";
import { atomicWriteJson, readJsonFile } from "../storage/jsonFileStore.ts";

interface RevocationState {
  revokedSessionIds: Record<string, number>; // sid -> exp epoch seconds
  oauthStates: Record<string, number>; // state -> expiresAt ms
  minSessionIssuedAt: number; // invalidate all sessions issued before this epoch seconds
}

interface RateBucket {
  count: number;
  resetAtMs: number;
}

export class AuthService {
  private readonly statePath: string;
  private readonly config: AppConfig;
  private readonly loginBuckets = new Map<string, RateBucket>();

  constructor(config: AppConfig) {
    this.config = config;
    this.statePath = path.join(config.dataDir, "private", "auth-state.json");
  }

  private readState(): RevocationState {
    return readJsonFile<RevocationState>(this.statePath, {
      revokedSessionIds: {},
      oauthStates: {},
      minSessionIssuedAt: 0
    });
  }

  private writeState(state: RevocationState): void {
    const nowSec = Math.floor(Date.now() / 1000);
    for (const [sid, exp] of Object.entries(state.revokedSessionIds)) {
      if (exp < nowSec) delete state.revokedSessionIds[sid];
    }
    const nowMs = Date.now();
    for (const [st, exp] of Object.entries(state.oauthStates)) {
      if (exp < nowMs) delete state.oauthStates[st];
    }
    atomicWriteJson(this.statePath, state);
  }

  isRateLimited(clientIp: string): boolean {
    const now = Date.now();
    const bucket = this.loginBuckets.get(clientIp);
    if (!bucket || now > bucket.resetAtMs) return false;
    return bucket.count >= this.config.loginRateLimitMax;
  }

  private recordLoginFailure(clientIp: string): void {
    const now = Date.now();
    const windowMs = this.config.loginRateLimitWindowSeconds * 1000;
    const bucket = this.loginBuckets.get(clientIp);
    if (!bucket || now > bucket.resetAtMs) {
      this.loginBuckets.set(clientIp, { count: 1, resetAtMs: now + windowMs });
    } else {
      bucket.count += 1;
    }
  }

  private clearLoginFailures(clientIp: string): void {
    this.loginBuckets.delete(clientIp);
  }

  login(username: string, password: string, clientIp: string, totpCode?: string): {
    ok: true;
    token: string;
    csrfToken: string;
    expiresInSeconds: number;
    username: string;
  } | {
    ok: false;
    status: 401 | 429 | 503;
    error: string;
  } {
    if (this.isRateLimited(clientIp)) {
      return { ok: false, status: 429, error: "Too many login attempts. Please wait and retry." };
    }
    if (!this.config.adminPasswordHash) {
      return {
        ok: false,
        status: 503,
        error: "Administrator password hash is not configured. Run `npm run init-admin` privately on the server."
      };
    }
    const userMatches =
      username.length === this.config.adminUsername.length &&
      crypto.timingSafeEqual(Buffer.from(username), Buffer.from(this.config.adminUsername));
    const passMatches = verifyPasswordArgon2id(password, this.config.adminPasswordHash);
    if (!userMatches || !passMatches) {
      this.recordLoginFailure(clientIp);
      return { ok: false, status: 401, error: "Invalid administrator credentials." };
    }
    if (this.config.adminTotpSecret) {
      if (!totpCode || !verifyTotpCode(this.config.adminTotpSecret, totpCode)) {
        this.recordLoginFailure(clientIp);
        return { ok: false, status: 401, error: "Valid two-factor authentication code required." };
      }
    }
    this.clearLoginFailures(clientIp);
    const nowSec = Math.floor(Date.now() / 1000);
    const ttlSeconds = 8 * 3600; // Short-lived 8h admin cookie
    const csrfToken = crypto.randomBytes(24).toString("base64url");
    const sid = crypto.randomUUID();
    const token = signToken(
      { sub: this.config.adminUsername, typ: "admin", sid, iat: nowSec, exp: nowSec + ttlSeconds, csrf: csrfToken },
      this.config.sessionSecret
    );
    return { ok: true, token, csrfToken, expiresInSeconds: ttlSeconds, username: this.config.adminUsername };
  }

  verifyAdminToken(token: string | null | undefined): SignedPayload | null {
    if (!token) return null;
    const payload = verifyToken(token, this.config.sessionSecret, "admin");
    if (!payload) return null;
    const state = this.readState();
    if (state.revokedSessionIds[payload.sid]) return null;
    if (payload.iat < state.minSessionIssuedAt) return null;
    return payload;
  }

  revokeSession(payload: SignedPayload): void {
    const state = this.readState();
    state.revokedSessionIds[payload.sid] = payload.exp;
    this.writeState(state);
  }

  invalidateAllSessions(): void {
    const state = this.readState();
    state.minSessionIssuedAt = Math.floor(Date.now() / 1000) + 1;
    this.writeState(state);
  }

  issueOAuthState(): string {
    const stateVal = crypto.randomBytes(24).toString("base64url");
    const state = this.readState();
    state.oauthStates[stateVal] = Date.now() + 10 * 60 * 1000;
    this.writeState(state);
    return stateVal;
  }

  consumeOAuthState(stateVal: string): boolean {
    const state = this.readState();
    const exp = state.oauthStates[stateVal];
    if (!exp || exp < Date.now()) return false;
    delete state.oauthStates[stateVal];
    this.writeState(state);
    return true;
  }

  isTwoFactorEnabled(): boolean {
    return Boolean(this.config.adminTotpSecret);
  }
}
