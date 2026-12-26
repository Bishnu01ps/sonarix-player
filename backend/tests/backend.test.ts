import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import type { AddressInfo } from "node:net";
import { loadConfig } from "../src/config.ts";
import { createSonarixServer } from "../src/server.ts";
import { hashPasswordArgon2id } from "../src/crypto/password.ts";
import { computeTotpCode, decryptSecret, encryptSecret, sha256Hex } from "../src/crypto/tokens.ts";
import { RevisionConflictError } from "../src/services/publisherService.ts";

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeSyntheticWav(freq = 440, durationSec = 0.25): Buffer {
  const sr = 44100;
  const n = Math.floor(sr * durationSec);
  const dataSize = n * 2 * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < n; i++) {
    const s = Math.round(0.4 * Math.sin((2 * Math.PI * freq * i) / sr) * 32767);
    buf.writeInt16LE(s, 44 + i * 4);
    buf.writeInt16LE(s, 44 + i * 4 + 2);
  }
  return buf;
}

test("Argon2id password hashing and AES-256-GCM encryption roundtrip", () => {
  const pwHash = hashPasswordArgon2id("Correct-Horse-Battery-99");
  assert.ok(pwHash.startsWith("$argon2id$v=19$"));

  const key = crypto.randomBytes(32).toString("hex");
  const encrypted = encryptSecret("1//0g_example_refresh_token", key);
  assert.ok(encrypted.startsWith("v1:"));
  assert.equal(decryptSecret(encrypted, key), "1//0g_example_refresh_token");
});

test("End-to-end database-free API lifecycle: auth, upload, publish, conflicts, range download, revocation, restore", async () => {
  const tmpDir = makeTempDir("sonarix-e2e-");
  const testPassword = "Test-Admin-Password-2026!";
  const totpSecret = "JBSWY3DPEHPK3PXP";
  const cfg = loadConfig({
    nodeEnv: "test",
    port: 0,
    host: "127.0.0.1",
    dataDir: tmpDir,
    cookieSecure: false,
    adminUsername: "admin",
    adminPasswordHash: hashPasswordArgon2id(testPassword),
    sessionSecret: crypto.randomBytes(32).toString("hex"),
    tokenEncryptionKey: crypto.randomBytes(32).toString("hex"),
    adminTotpSecret: totpSecret,
    deviceAccessMode: "open_with_registration",
    loginRateLimitMax: 4
  });

  const instance = await createSonarixServer(cfg);
  await new Promise<void>((resolve) => instance.server.listen(0, "127.0.0.1", resolve));
  const port = (instance.server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  try {
    // 1. Health endpoint
    const health = await fetch(`${baseUrl}/health`).then((r) => r.json());
    assert.equal(health.status, "ok");
    assert.equal(health.databaseFree, true);
    assert.equal(health.libraryRevision, 1);

    // 2. Unauthorized admin route rejected
    const unauthRes = await fetch(`${baseUrl}/admin/dashboard`);
    assert.equal(unauthRes.status, 401);

    // 3. Default 3 categories seeded cleanly
    const catsRes = await fetch(`${baseUrl}/categories`).then((r) => r.json());
    assert.deepEqual(
      catsRes.categories.map((c: { name: string }) => c.name),
      ["EDM Songs", "Sound Check", "Drop"]
    );

    // 4. Admin login requires valid Argon2id password AND valid TOTP
    const badLogin = await fetch(`${baseUrl}/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "wrong" })
    });
    assert.equal(badLogin.status, 401);

    const validTotp = computeTotpCode(totpSecret);
    const loginRes = await fetch(`${baseUrl}/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: testPassword, totpCode: validTotp })
    });
    assert.equal(loginRes.status, 200);
    const cookieHeader = loginRes.headers.get("set-cookie")!.split(";")[0];
    const loginJson = await loginRes.json();
    const csrf = loginJson.csrfToken;
    assert.ok(csrf);

    const adminHeaders = { Cookie: cookieHeader, "X-CSRF-Token": csrf, "Content-Type": "application/json" };

    // 5. CSRF protection blocks mutations without header
    const noCsrf = await fetch(`${baseUrl}/admin/categories`, {
      method: "POST",
      headers: { Cookie: cookieHeader, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Techno" })
    });
    assert.equal(noCsrf.status, 403);

    // 6. Create dynamic category without APK changes
    const newCatRes = await fetch(`${baseUrl}/admin/categories`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ name: "Warmup Sets", color: "#00D4FF", order: 4 })
    });
    assert.equal(newCatRes.status, 201);
    const newCat = await newCatRes.json();

    // 7. Chunked upload with SHA-256 verification + multi-category assignment
    const wavBytes = makeSyntheticWav(440, 0.25);
    const wavHash = sha256Hex(wavBytes);
    const initUp = await fetch(`${baseUrl}/admin/uploads`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        fileName: "pulse-test.wav",
        totalSize: wavBytes.length,
        expectedSha256: wavHash,
        title: "Pulse Test Track",
        artist: "SONARIX Lab",
        categoryIds: ["cat-edm-songs", newCat.id],
        bpm: 128,
        musicalKey: "Am"
      })
    });
    assert.equal(initUp.status, 201);
    const { uploadId } = await initUp.json();

    const half = Math.floor(wavBytes.length / 2);
    const c1 = await fetch(`${baseUrl}/admin/uploads/resume?uploadId=${uploadId}`, {
      method: "POST",
      headers: { Cookie: cookieHeader, "X-CSRF-Token": csrf, "X-Upload-Offset": "0" },
      body: new Uint8Array(wavBytes.subarray(0, half))
    });
    assert.equal(c1.status, 200);
    const c1Json = await c1.json();
    assert.equal(c1Json.completed, false);
    assert.equal(c1Json.receivedBytes, half);

    const c2 = await fetch(`${baseUrl}/admin/uploads/resume?uploadId=${uploadId}`, {
      method: "POST",
      headers: { Cookie: cookieHeader, "X-CSRF-Token": csrf, "X-Upload-Offset": String(half) },
      body: new Uint8Array(wavBytes.subarray(half))
    });
    assert.equal(c2.status, 200);
    const c2Json = await c2.json();
    assert.equal(c2Json.completed, true);
    const songId = c2Json.song.id;
    assert.equal(c2Json.song.camelotKey, "8A");

    // 8. Duplicate detection by SHA-256
    const dupRes = await fetch(`${baseUrl}/admin/uploads`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ fileName: "copy.wav", totalSize: wavBytes.length, expectedSha256: wavHash })
    });
    assert.equal(dupRes.status, 200);
    assert.equal((await dupRes.json()).duplicateSongId, songId);

    // 9. Corrupt upload rejected cleanly
    const badUp = await fetch(`${baseUrl}/admin/uploads`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ fileName: "bad.wav", totalSize: 16, expectedSha256: "a".repeat(64) })
    }).then((r) => r.json());
    const corruptRes = await fetch(`${baseUrl}/admin/uploads/resume?uploadId=${badUp.uploadId}`, {
      method: "POST",
      headers: { Cookie: cookieHeader, "X-CSRF-Token": csrf, "X-Upload-Offset": "0" },
      body: new Uint8Array(Buffer.alloc(16, 42))
    });
    assert.equal(corruptRes.status, 422);

    // 10. Promote song to published and publish revision 2
    await fetch(`${baseUrl}/admin/songs/${songId}`, {
      method: "PATCH",
      headers: adminHeaders,
      body: JSON.stringify({ status: "published" })
    });
    const pubRes = await fetch(`${baseUrl}/admin/library/publish`, {
      method: "POST",
      headers: { ...adminHeaders, "Idempotency-Key": "pub-key-1" },
      body: JSON.stringify({ expectedRevision: 1 })
    });
    assert.equal(pubRes.status, 200);
    const pubJson = await pubRes.json();
    assert.equal(pubJson.manifest.libraryRevision, 2);

    // 11. Stale revision publish returns 409 Conflict
    const conflictRes = await fetch(`${baseUrl}/admin/library/publish`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ expectedRevision: 1 })
    });
    assert.equal(conflictRes.status, 409);

    // 12. Interrupted publish leaves previous manifest completely readable
    await assert.rejects(
      () => instance.deps.publisher.publish({ actor: "admin", scope: "library", simulateFailureBeforeFlip: true }),
      /Simulated publish interruption/
    );
    const manifestAfterFail = await fetch(`${baseUrl}/sync/manifest`).then((r) => r.json());
    assert.equal(manifestAfterFail.libraryRevision, 2);

    // 13. ETag 304 check
    const firstManifest = await fetch(`${baseUrl}/sync/manifest`);
    const etag = firstManifest.headers.get("etag")!;
    const notMod = await fetch(`${baseUrl}/sync/manifest`, { headers: { "If-None-Match": etag } });
    assert.equal(notMod.status, 304);

    // 14. Register device & test byte-range download (206) + SHA-256 header
    const deviceId = crypto.randomUUID();
    const regRes = await fetch(`${baseUrl}/devices/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId, deviceModel: "moto g57 power", appVersionName: "1.0.0", appVersionCode: 1 })
    });
    assert.equal(regRes.status, 201);
    const { accessToken } = await regRes.json();

    const dlPart = await fetch(`${baseUrl}/songs/${songId}/download`, {
      headers: { Authorization: `Bearer ${accessToken}`, Range: "bytes=0-99" }
    });
    assert.equal(dlPart.status, 206);
    assert.equal(dlPart.headers.get("x-content-sha256"), wavHash);
    assert.equal((await dlPart.arrayBuffer()).byteLength, 100);

    // 15. Revoking device blocks future downloads immediately
    const revRes = await fetch(`${baseUrl}/admin/devices/${deviceId}/revoke`, { method: "POST", headers: adminHeaders });
    assert.equal(revRes.status, 200);
    const blockedDl = await fetch(`${baseUrl}/songs/${songId}/download`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    assert.equal(blockedDl.status, 401);

    // 16. Backup restore creates a new higher revision
    const restoreRes = await fetch(`${baseUrl}/admin/backups/1/restore`, { method: "POST", headers: adminHeaders });
    assert.equal(restoreRes.status, 200);
    const restored = await restoreRes.json();
    assert.ok(restored.manifest.libraryRevision >= 3);

    // 17. Release validation rejects non-HTTPS or bad SHA
    const badRel = await fetch(`${baseUrl}/admin/releases`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ versionName: "1.0.1", versionCode: 2, assetName: "SONARIX-v1.0.1.apk", downloadUrl: "http://insecure.test/a.apk", sha256: "bad", size: 1000 })
    });
    assert.equal(badRel.status, 400);

    // 18. Valid release published cleanly
    const goodRel = await fetch(`${baseUrl}/admin/releases`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        versionName: "1.0.1",
        versionCode: 2,
        tagName: "v1.0.1",
        releaseNotes: "Stability improvements",
        assetName: "SONARIX-v1.0.1.apk",
        downloadUrl: "https://github.com/example/sonarix/releases/download/v1.0.1/SONARIX-v1.0.1.apk",
        sha256: "f".repeat(64),
        size: 18500000,
        channel: "stable"
      })
    });
    assert.equal(goodRel.status, 200);
    const latest = await fetch(`${baseUrl}/app/releases/latest`).then((r) => r.json());
    assert.equal(latest.latestRelease.versionName, "1.0.1");

    // 19. Logout revokes cookie session
    await fetch(`${baseUrl}/admin/logout`, { method: "POST", headers: adminHeaders });
    const afterLogout = await fetch(`${baseUrl}/admin/dashboard`, { headers: { Cookie: cookieHeader } });
    assert.equal(afterLogout.status, 401);

    // Direct check for RevisionConflictError export
    assert.equal(new RevisionConflictError(1, 2).currentRevision, 2);
  } finally {
    await instance.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
