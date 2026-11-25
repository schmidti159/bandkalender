// Change counter for live updates: every successful state-changing API request bumps it,
// and open clients poll GET /api/version (one row read) to know when to reload.
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "./auth";

export async function currentVersion(db: D1Database): Promise<number> {
  const row = await db.prepare("SELECT value FROM app_state WHERE key = 'version'").first<{ value: number }>();
  return row?.value ?? 0;
}

export const bumpVersionOnChange: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next();
  const method = c.req.method;
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS" && c.res.status < 400) {
    try {
      await c.env.DB.prepare("UPDATE app_state SET value = value + 1 WHERE key = 'version'").run();
    } catch (err) {
      // The change itself succeeded; a missed bump only delays other clients until their next focus/reload.
      console.error("version bump failed", err);
    }
  }
};
