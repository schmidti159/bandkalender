import type { Context, Hono } from "hono";
import type { AppEnv } from "../auth";
import { hashPassword, randomToken, verifyPassword } from "../crypto";
import { linkOrigin } from "../config";
import { listMembers, toMe } from "../db";
import { ValidationError, asObject, newPassword, requiredString } from "../validate";

export function icsUrl(c: Context<AppEnv>, token: string): string {
  return `${linkOrigin(c.env, c.req.url)}/calendar/${token}.ics`;
}

export function registerMeRoutes(api: Hono<AppEnv>) {
  api.get("/me", (c) => c.json(toMe(c.get("user"))));

  api.patch("/me", async (c) => {
    const body = asObject(await c.req.json());
    const displayName = requiredString(body, "displayName", "Anzeigename", 60);
    const user = c.get("user");
    await c.env.DB.prepare("UPDATE users SET display_name = ? WHERE id = ?").bind(displayName, user.id).run();
    return c.json(toMe({ ...user, display_name: displayName }));
  });

  api.post("/me/password", async (c) => {
    const body = asObject(await c.req.json());
    const user = c.get("user");
    const current = typeof body.currentPassword === "string" ? body.currentPassword : "";
    const valid = await verifyPassword(current, {
      algo: user.password_algo,
      hash: user.password_hash,
      salt: user.password_salt,
      iterations: user.password_iterations,
    });
    if (!valid) throw new ValidationError("Das aktuelle Passwort ist falsch.");
    const next = newPassword(body, "newPassword");
    if (next === current) throw new ValidationError("Das neue Passwort muss sich vom alten unterscheiden.");
    const rec = await hashPassword(next);
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE users SET password_algo = ?, password_hash = ?, password_salt = ?, password_iterations = ?,
                must_change_password = 0 WHERE id = ?`,
      ).bind(rec.algo, rec.hash, rec.salt, rec.iterations, user.id),
      // Log out all other devices.
      c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?").bind(user.id, c.get("sessionHash")),
    ]);
    return c.json(toMe({ ...user, must_change_password: 0 }));
  });

  api.get("/me/ics", (c) => c.json({ url: icsUrl(c, c.get("user").ics_token) }));

  api.post("/me/ics/regenerate", async (c) => {
    const token = randomToken(32);
    await c.env.DB.prepare("UPDATE users SET ics_token = ? WHERE id = ?").bind(token, c.get("user").id).run();
    return c.json({ url: icsUrl(c, token) });
  });

  api.get("/members", async (c) => c.json(await listMembers(c.env.DB)));
}
