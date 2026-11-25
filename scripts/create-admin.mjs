#!/usr/bin/env node
// Creates an admin account directly in D1.
//   pnpm create-admin            → local dev database
//   pnpm create-admin --remote   → the deployed Cloudflare D1 database
// The password is asked interactively (hidden), or taken from ADMIN_PASSWORD for automation.
import { createInterface } from "node:readline/promises";
import { MIN_PASSWORD_LENGTH, USERNAME_RE, executeSql, userInsertSql } from "./lib.mjs";

const remote = process.argv.includes("--remote");

/** Line reader that buffers input, so it also works with piped stdin. */
const rl = createInterface({ input: process.stdin, terminal: false });
const lines = rl[Symbol.asyncIterator]();
async function ask(question) {
  process.stdout.write(question);
  const { value, done } = await lines.next();
  return done ? "" : String(value).trim();
}

/** Reads a line from the terminal without echoing it. */
function askHidden(question) {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) {
      reject(new Error("Kein Terminal – Passwort bitte über ADMIN_PASSWORD übergeben."));
      return;
    }
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const onData = (ch) => {
      if (ch === "\r" || ch === "\n" || ch === "\u0004") {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.off("data", onData);
        stdout.write("\n");
        resolve(value);
      } else if (ch === "\u0003") {
        stdin.setRawMode(false);
        process.exit(130);
      } else if (ch === "\u007f" || ch === "\b") {
        value = value.slice(0, -1);
      } else {
        value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

console.log(`Admin-Konto anlegen (${remote ? "REMOTE / Cloudflare" : "lokale Entwicklungsdatenbank"})\n`);

const username = await ask("Benutzername: ");
if (!USERNAME_RE.test(username)) {
  console.error("Ungültiger Benutzername (2–32 Zeichen: Buchstaben, Ziffern, Punkt, Binde- und Unterstrich).");
  process.exit(1);
}
const displayName = (await ask(`Anzeigename [${username}]: `)) || username;
rl.close();

let password = process.env.ADMIN_PASSWORD;
if (!password) {
  password = await askHidden(`Passwort (min. ${MIN_PASSWORD_LENGTH} Zeichen): `);
  const repeat = await askHidden("Passwort wiederholen: ");
  if (password !== repeat) {
    console.error("Die Passwörter stimmen nicht überein.");
    process.exit(1);
  }
}
if (password.length < MIN_PASSWORD_LENGTH) {
  console.error(`Das Passwort muss mindestens ${MIN_PASSWORD_LENGTH} Zeichen lang sein.`);
  process.exit(1);
}

const sql = await userInsertSql({ username, displayName, password, isAdmin: true, mustChangePassword: false });
if (!executeSql(sql, { remote })) {
  console.error("\nFehler beim Anlegen (existiert der Benutzername schon? Wurden die Migrationen ausgeführt?)");
  process.exit(1);
}
console.log(`\n✔ Admin „${username}“ angelegt.`);
