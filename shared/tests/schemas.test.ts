import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  formatRevisionFolder,
  harmonicCompatibilityScore,
  toCamelotKey,
  validateCategoriesDocument,
  validateSamplesDocument,
  validateSettingsDocument,
  validateSongsDocument,
  validateVersionDocument
} from "../src/index.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readFixture = (name: string) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, "../fixtures", name), "utf8"));

test("default categories seed contains exactly 3 editable categories", () => {
  const doc = readFixture("default-categories.json");
  const res = validateCategoriesDocument(doc);
  assert.equal(res.valid, true, res.errors.join("; "));
  assert.equal(doc.categories.length, 3);
  assert.deepEqual(
    doc.categories.map((c: { name: string }) => c.name),
    ["EDM Songs", "Sound Check", "Drop"]
  );
});

test("settings, samples, and version fixtures pass strict validation", () => {
  assert.equal(validateSettingsDocument(readFixture("settings.json")).valid, true);
  assert.equal(validateSamplesDocument(readFixture("samples.json")).valid, true);
  assert.equal(validateVersionDocument(readFixture("version.json")).valid, true);
});

test("song validation rejects dangling category references and invalid checksums", () => {
  const bad = {
    schemaVersion: 1,
    revision: 1,
    updatedAt: new Date().toISOString(),
    songs: [
      {
        id: "song-001",
        title: "Test Signal",
        artist: "SONARIX",
        categoryIds: ["cat-missing"],
        contentVersion: 1,
        status: "published",
        mimeType: "audio/wav",
        format: "wav",
        size: 1024,
        sha256: "NOT-A-HASH",
        durationMs: 1000,
        downloadEndpoint: "/api/v1/songs/song-001/download"
      }
    ]
  };
  const res = validateSongsDocument(bad, new Set(["cat-edm-songs"]));
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes("sha256")));
  assert.ok(res.errors.some((e) => e.includes("cat-missing")));
});

test("Camelot wheel conversion and harmonic compatibility", () => {
  assert.equal(toCamelotKey("Am"), "8A");
  assert.equal(toCamelotKey("C Major"), "8B");
  assert.equal(toCamelotKey("F#m"), "11A");
  assert.equal(harmonicCompatibilityScore("8A", "8A"), 1.0);
  assert.ok(harmonicCompatibilityScore("8A", "9A") > 0.9);
  assert.ok(harmonicCompatibilityScore("8A", "8B") > 0.85);
  assert.ok(harmonicCompatibilityScore("12A", "1A") > 0.9);
  assert.ok(harmonicCompatibilityScore("8A", "2A") < 0.3);
});

test("revision folder formatting uses 6 digits", () => {
  assert.equal(formatRevisionFolder(1), "000001");
  assert.equal(formatRevisionFolder(25), "000025");
  assert.equal(formatRevisionFolder(123456), "123456");
});
