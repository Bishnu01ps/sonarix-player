import readline from "node:readline";
import crypto from "node:crypto";
import { hashPasswordArgon2id } from "../crypto/password.ts";

/**
 * Private interactive CLI to initialize administrator credentials.
 * Reads password with hidden input (no terminal echo) and outputs environment variables
 * containing an Argon2id hash, SESSION_SECRET, and TOKEN_ENCRYPTION_KEY.
 * NEVER commit the generated output.
 */
function readHidden(promptText: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const origWrite = (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput;
    let muted = false;
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
      if (muted && !s.includes("\n") && !s.includes("\r")) return;
      origWrite.call(rl, s);
    };
    rl.question(promptText, (answer) => {
      muted = false;
      console.log("");
      rl.close();
      resolve(answer);
    });
    muted = true;
  });
}

async function main() {
  console.log("SONARIX PLAYER — Private Administrator Setup (Argon2id)");
  console.log("Administrator username: admin");
  const p1 = await readHidden("Enter new admin password (min 10 chars, hidden): ");
  const p2 = await readHidden("Confirm admin password (hidden): ");
  if (p1 !== p2) {
    console.error("ERROR: Passwords do not match.");
    process.exit(1);
  }
  const hash = hashPasswordArgon2id(p1);
  const sessionSecret = crypto.randomBytes(32).toString("hex");
  const tokenKey = crypto.randomBytes(32).toString("hex");
  console.log("\n# Add these privately to your server .env (NEVER commit to Git):");
  console.log(`ADMIN_USERNAME=admin`);
  console.log(`ADMIN_PASSWORD_HASH=${hash}`);
  console.log(`SESSION_SECRET=${sessionSecret}`);
  console.log(`TOKEN_ENCRYPTION_KEY=${tokenKey}`);
}

void main();
