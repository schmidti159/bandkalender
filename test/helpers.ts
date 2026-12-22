import { env, exports } from "cloudflare:workers";
import { hashPassword, randomToken } from "../worker/crypto";
import { nowIso } from "../worker/db";

/** Tables are shared between tests in a file, so each test starts from an empty database. */
export async function resetDb() {
  await env.DB.batch(
    [
      ...["attendance", "rsvps", "events", "sessions", "login_attempts", "users"].map((t) =>
        env.DB.prepare(`DELETE FROM ${t}`),
      ),
      env.DB.prepare("UPDATE app_state SET value = 0 WHERE key = 'version'"),
    ],
  );
}

export const ORIGIN = "https://bandkalender.test";
export const PASSWORD = "geheim-geheim-123";

export interface SeededUser {
  id: string;
  username: string;
  icsToken: string;
}

export async function seedUser(
  username: string,
  opts: { isAdmin?: boolean; mustChangePassword?: boolean; password?: string } = {},
): Promise<SeededUser> {
  const rec = await hashPassword(opts.password ?? PASSWORD);
  const id = crypto.randomUUID();
  const icsToken = randomToken(32);
  await env.DB.prepare(
    `INSERT INTO users (id, username, display_name, password_algo, password_hash, password_salt, password_iterations,
                        is_admin, must_change_password, ics_token, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      username,
      username.charAt(0).toUpperCase() + username.slice(1),
      rec.algo,
      rec.hash,
      rec.salt,
      rec.iterations,
      opts.isAdmin ? 1 : 0,
      opts.mustChangePassword ? 1 : 0,
      icsToken,
      nowIso(),
    )
    .run();
  return { id, username, icsToken };
}

export function call(path: string, init: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { ...init.headers };
  if (init.body !== undefined) headers["content-type"] ??= "application/json";
  if (init.cookie) headers.cookie = init.cookie;
  return (exports as unknown as { default: Fetcher }).default.fetch(
    new Request(`${ORIGIN}${path}`, {
      method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
      headers,
      body: init.body === undefined ? undefined : typeof init.body === "string" ? init.body : JSON.stringify(init.body),
    }),
  );
}

/** Logs in and returns the session cookie ("sid=..."). */
export async function login(username: string, password = PASSWORD): Promise<string> {
  const res = await call("/api/login", { body: { username, password } });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${await res.text()}`);
  const setCookie = res.headers.get("set-cookie") ?? "";
  const match = /sid=([^;]+)/.exec(setCookie);
  if (!match) throw new Error("no session cookie");
  return `sid=${match[1]}`;
}

export const timedEvent = {
  summary: "Bandprobe",
  start: "2026-12-01T18:00:00.000Z",
  end: "2026-12-01T21:00:00.000Z",
  allDay: false,
  location: "Proberaum",
};
