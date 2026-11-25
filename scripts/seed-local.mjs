#!/usr/bin/env node
// Seeds the LOCAL development database with test accounts. Never runs against the remote database.
//
// Local test accounts (development only):
//   admin / dev-passwort-123   (admin)
//   test  / dev-passwort-123   (member, must change password on first login)
import { executeSql, userInsertSql } from "./lib.mjs";

const DEV_PASSWORD = "dev-passwort-123";

if (process.argv.includes("--remote")) {
  console.error("seed-local ist nur für die lokale Entwicklungsdatenbank gedacht.");
  process.exit(1);
}

const statements =
  "DELETE FROM users WHERE username IN ('admin', 'test');\n" +
  (await userInsertSql({
    username: "admin",
    displayName: "Admin",
    password: DEV_PASSWORD,
    isAdmin: true,
    mustChangePassword: false,
  })) +
  (await userInsertSql({
    username: "test",
    displayName: "Test Mitglied",
    password: DEV_PASSWORD,
    isAdmin: false,
    mustChangePassword: true,
  }));

if (!executeSql(statements, { remote: false })) process.exit(1);
console.log("\n✔ Lokale Testkonten angelegt: admin und test (Passwort siehe scripts/seed-local.mjs).");
