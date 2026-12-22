import type { Hono } from "hono";
import { type AppEnv, clearFailures, createSession, destroySession, isLockedOut, recordFailure, throttleKey } from "../auth";
import { hashPassword, needsRehash, verifyPassword, type PasswordRecord } from "../crypto";
import { toMe, type UserRow } from "../db";
import { asObject } from "../validate";

const LOGIN_FAILED = "Benutzername oder Passwort falsch.";

/** Used when the username does not exist, so the response time does not reveal valid usernames. */
const DUMMY_RECORD: PasswordRecord = {
  algo: "pbkdf2-sha256",
  hash: "0".repeat(64),
  salt: "0".repeat(32),
  iterations: 100_000,
};

export function registerAuthRoutes(api: Hono<AppEnv>) {
  api.post("/login", async (c) => {
    const body = asObject(await c.req.json());
    const username = typeof body.username === "string" ? body.username.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!username || !password || username.length > 64 || password.length > 200) {
      return c.json({ error: LOGIN_FAILED }, 401);
    }

    const db = c.env.DB;
    const key = throttleKey(c, username);
    if (await isLockedOut(db, key)) {
      return c.json({ error: "Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen." }, 429);
    }

    const user = await db.prepare("SELECT * FROM users WHERE username = ?").bind(username).first<UserRow>();
    const record: PasswordRecord = user
      ? {
          algo: user.password_algo,
          hash: user.password_hash,
          salt: user.password_salt,
          iterations: user.password_iterations,
        }
      : DUMMY_RECORD;
    // Former (deactivated) members get the same answer as a wrong password.
    const ok = (await verifyPassword(password, record)) && user !== null && user.deactivated_at === null;
    if (!ok || !user) {
      await recordFailure(db, key);
      return c.json({ error: LOGIN_FAILED }, 401);
    }

    await clearFailures(db, key);
    if (needsRehash(record)) {
      const fresh = await hashPassword(password);
      await db
        .prepare("UPDATE users SET password_algo = ?, password_hash = ?, password_salt = ?, password_iterations = ? WHERE id = ?")
        .bind(fresh.algo, fresh.hash, fresh.salt, fresh.iterations, user.id)
        .run();
    }
    await createSession(c, user.id);
    return c.json(toMe(user));
  });

  api.post("/logout", async (c) => {
    await destroySession(c);
    return c.json({ ok: true });
  });
}
