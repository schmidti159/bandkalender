// Sessions, login throttling and auth middleware.
import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { randomToken, sha256Hex } from "./crypto";
import { nowIso, type UserRow } from "./db";

export type AppEnv = {
  Bindings: Env;
  Variables: { user: UserRow; sessionHash: string };
};

export const SESSION_COOKIE = "sid";
const SESSION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export const MAX_LOGIN_FAILURES = 10;
const LOCK_WINDOW_MS = 15 * 60 * 1000;

const sessionExpiry = () => new Date(Date.now() + SESSION_DAYS * DAY_MS).toISOString();

export async function createSession(c: Context<AppEnv>, userId: string): Promise<void> {
  const token = randomToken(32);
  await c.env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .bind(await sha256Hex(token), userId, sessionExpiry(), nowIso())
    .run();
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function destroySession(c: Context<AppEnv>): Promise<void> {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256Hex(token)).run();
  }
  deleteCookie(c, SESSION_COOKIE, { path: "/", secure: true });
}

/** Paths a user with `must_change_password` may still use. */
const PASSWORD_CHANGE_ALLOWED = new Set(["/api/me", "/api/me/password", "/api/logout"]);

/** Requires a valid session; sets `user` and `sessionHash`. Slides the expiry at most once per day. */
export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return c.json({ error: "Nicht angemeldet." }, 401);
  const hash = await sha256Hex(token);
  const row = await c.env.DB.prepare(
    `SELECT u.*, s.expires_at AS session_expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ? AND u.deactivated_at IS NULL`,
  )
    .bind(hash, nowIso())
    .first<UserRow & { session_expires_at: string }>();
  if (!row) {
    deleteCookie(c, SESSION_COOKIE, { path: "/", secure: true });
    return c.json({ error: "Nicht angemeldet." }, 401);
  }
  const { session_expires_at, ...user } = row;
  if (Date.parse(session_expires_at) - Date.now() < (SESSION_DAYS - 1) * DAY_MS) {
    await c.env.DB.prepare("UPDATE sessions SET expires_at = ? WHERE token_hash = ?").bind(sessionExpiry(), hash).run();
  }
  if (user.must_change_password === 1 && !PASSWORD_CHANGE_ALLOWED.has(c.req.path)) {
    return c.json({ error: "Bitte zuerst das Passwort ändern." }, 403);
  }
  c.set("user", user);
  c.set("sessionHash", hash);
  await next();
};

export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.get("user").is_admin !== 1) return c.json({ error: "Nur für Admins." }, 403);
  await next();
};

/**
 * CSRF protection: every state-changing API request must be JSON. Browsers cannot send
 * cross-site JSON without a CORS preflight (which we never allow), and the session
 * cookie is SameSite=Lax on top.
 */
export const requireJson: MiddlewareHandler<AppEnv> = async (c, next) => {
  const method = c.req.method;
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    const type = c.req.header("content-type") ?? "";
    if (!type.toLowerCase().startsWith("application/json")) {
      return c.json({ error: "Content-Type application/json erforderlich." }, 415);
    }
  }
  await next();
};

// --- Login throttling ---------------------------------------------------------

export function throttleKey(c: Context<AppEnv>, username: string): string {
  const ip = c.req.header("cf-connecting-ip") ?? "local";
  return `${username.toLowerCase()}|${ip}`;
}

export async function isLockedOut(db: D1Database, key: string): Promise<boolean> {
  const row = await db
    .prepare("SELECT failures, window_start FROM login_attempts WHERE key = ?")
    .bind(key)
    .first<{ failures: number; window_start: string }>();
  if (!row) return false;
  return row.failures >= MAX_LOGIN_FAILURES && Date.now() - Date.parse(row.window_start) < LOCK_WINDOW_MS;
}

export async function recordFailure(db: D1Database, key: string): Promise<void> {
  const now = nowIso();
  const windowStartLimit = new Date(Date.now() - LOCK_WINDOW_MS).toISOString();
  await db
    .prepare(
      `INSERT INTO login_attempts (key, failures, window_start) VALUES (?1, 1, ?2)
       ON CONFLICT(key) DO UPDATE SET
         failures     = CASE WHEN window_start < ?3 THEN 1 ELSE failures + 1 END,
         window_start = CASE WHEN window_start < ?3 THEN ?2 ELSE window_start END`,
    )
    .bind(key, now, windowStartLimit)
    .run();
}

export async function clearFailures(db: D1Database, key: string): Promise<void> {
  await db.prepare("DELETE FROM login_attempts WHERE key = ?").bind(key).run();
}
