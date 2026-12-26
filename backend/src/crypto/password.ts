import crypto from "node:crypto";

const DEFAULT_MEMORY_KIB = 19456; // OWASP recommended baseline (~19 MiB)
const DEFAULT_PASSES = 2;
const DEFAULT_PARALLELISM = 1;
const DEFAULT_TAG_LENGTH = 32;

function toB64NoPad(buf: Buffer): string {
  return buf.toString("base64").replace(/=+$/, "");
}

function fromB64NoPad(str: string): Buffer {
  const pad = str.length % 4 === 0 ? "" : "=".repeat(4 - (str.length % 4));
  return Buffer.from(str + pad, "base64");
}

/**
 * Generates a standard PHC-formatted Argon2id password hash using Node's native crypto.argon2Sync.
 * No native addons or external database libraries required.
 */
export function hashPasswordArgon2id(password: string): string {
  if (!password || password.length < 10) {
    throw new Error("Admin password must be at least 10 characters.");
  }
  const salt = crypto.randomBytes(16);
  const derived = crypto.argon2Sync("argon2id", {
    message: password,
    nonce: salt,
    parallelism: DEFAULT_PARALLELISM,
    tagLength: DEFAULT_TAG_LENGTH,
    memory: DEFAULT_MEMORY_KIB,
    passes: DEFAULT_PASSES
  });
  return `$argon2id$v=19$m=${DEFAULT_MEMORY_KIB},t=${DEFAULT_PASSES},p=${DEFAULT_PARALLELISM}$${toB64NoPad(salt)}$${toB64NoPad(derived)}`;
}

/**
 * Verifies a plaintext password against a PHC Argon2id hash in constant time.
 */
export function verifyPasswordArgon2id(password: string, phcHash: string): boolean {
  if (!password || !phcHash || !phcHash.startsWith("$argon2id$")) return false;
  const parts = phcHash.split("$");
  // ["", "argon2id", "v=19", "m=...,t=...,p=...", "<salt>", "<hash>"]
  if (parts.length !== 6) return false;
  const paramMap = new Map<string, number>();
  for (const item of parts[3].split(",")) {
    const [k, v] = item.split("=");
    if (k && v) paramMap.set(k, Number(v));
  }
  const memory = paramMap.get("m");
  const passes = paramMap.get("t");
  const parallelism = paramMap.get("p");
  if (!memory || !passes || !parallelism) return false;
  try {
    const salt = fromB64NoPad(parts[4]);
    const expected = fromB64NoPad(parts[5]);
    const actual = crypto.argon2Sync("argon2id", {
      message: password,
      nonce: salt,
      parallelism,
      tagLength: expected.length,
      memory,
      passes
    });
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
