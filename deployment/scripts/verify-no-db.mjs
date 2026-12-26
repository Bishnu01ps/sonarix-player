import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");

const FORBIDDEN_PACKAGES = [
  "prisma",
  "@prisma/client",
  "mongoose",
  "mongodb",
  "pg",
  "postgres",
  "mysql",
  "mysql2",
  "sqlite3",
  "better-sqlite3",
  "typeorm",
  "sequelize",
  "drizzle-orm",
  "@supabase/supabase-js",
  "firebase-admin",
  "firebase-firestore",
  "androidx.room",
  "androidx.work"
];

const IGNORE_DIRS = new Set(["node_modules", ".git", ".next", "dist", "build", ".gradle"]);

const violations = [];

function checkPackageJson(filePath) {
  const json = JSON.parse(fs.readFileSync(filePath, "utf8"));
  for (const field of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
    const deps = json[field] || {};
    for (const pkg of Object.keys(deps)) {
      if (FORBIDDEN_PACKAGES.includes(pkg)) {
        violations.push(`${path.relative(ROOT, filePath)} (${field}): forbidden dependency "${pkg}"`);
      }
    }
  }
}

function checkGradleFile(filePath) {
  const text = fs.readFileSync(filePath, "utf8");
  for (const bad of ["androidx.room", "androidx.work", "firebase-firestore", "firebase-database", "supabase", "sqlite-ktx"]) {
    const regex = new RegExp(`["']${bad.replace(".", "\\.")}`, "i");
    if (regex.test(text)) {
      violations.push(`${path.relative(ROOT, filePath)}: forbidden Gradle dependency matching "${bad}"`);
    }
  }
}

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.name === "package.json") {
      checkPackageJson(full);
    } else if (entry.name.endsWith(".gradle.kts") && !entry.name.includes("verify_no_database")) {
      checkGradleFile(full);
    }
  }
}

walk(ROOT);

if (violations.length > 0) {
  console.error("DATABASE-FREE CHECK FAILED:");
  for (const v of violations) console.error("  -", v);
  process.exit(1);
}

console.log("PASS: No prohibited database, ORM, Room, SQLite, or WorkManager dependencies found.");
