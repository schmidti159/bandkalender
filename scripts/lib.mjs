// Shared helpers for the CLI scripts. Hashing must match worker/crypto.ts exactly.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const PASSWORD_ALGO = "pbkdf2-sha256";
export const PASSWORD_ITERATIONS = 100_000;
export const MIN_PASSWORD_LENGTH = 10;
export const USERNAME_RE = /^[a-z0-9._-]{2,32}$/i;

const toHex = (bytes) => Buffer.from(bytes).toString("hex");

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PASSWORD_ITERATIONS },
    key,
    256,
  );
  return { algo: PASSWORD_ALGO, hash: toHex(bits), salt: toHex(salt), iterations: PASSWORD_ITERATIONS };
}

export function randomToken(bytes = 32) {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString("base64url");
}

const sql = (value) => `'${String(value).replace(/'/g, "''")}'`;

/** Builds an INSERT for a user row. */
export async function userInsertSql({ username, displayName, password, isAdmin, mustChangePassword }) {
  const rec = await hashPassword(password);
  const values = [
    sql(crypto.randomUUID()),
    sql(username),
    sql(displayName),
    sql(rec.algo),
    sql(rec.hash),
    sql(rec.salt),
    rec.iterations,
    isAdmin ? 1 : 0,
    mustChangePassword ? 1 : 0,
    sql(randomToken()),
    sql(new Date().toISOString()),
  ];
  return `INSERT INTO users (id, username, display_name, password_algo, password_hash, password_salt, password_iterations,
  is_admin, must_change_password, ics_token, created_at) VALUES (${values.join(", ")});\n`;
}

/** Runs SQL against the D1 database via wrangler (local or remote). The SQL file never contains plain passwords. */
export function executeSql(statements, { remote }) {
  const dir = mkdtempSync(join(tmpdir(), "bandkalender-"));
  const file = join(dir, "seed.sql");
  try {
    writeFileSync(file, statements, { mode: 0o600 });
    const result = spawnSync(
      "pnpm",
      ["exec", "wrangler", "d1", "execute", "DB", remote ? "--remote" : "--local", "--file", file, "--yes"],
      { stdio: "inherit" },
    );
    return result.status === 0;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
