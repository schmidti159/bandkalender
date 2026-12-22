import { Hono } from "hono";
import { type AppEnv, requireAdmin } from "../auth";
import { hashPassword, randomToken } from "../crypto";
import { nowIso, toAdminUser, type UserRow } from "../db";
import { ValidationError, asObject, newPassword, optionalBoolean, optionalString, requiredString, username } from "../validate";

export function registerAdminRoutes(api: Hono<AppEnv>) {
  const admin = new Hono<AppEnv>();
  admin.use(requireAdmin);

  admin.get("/users", async (c) => {
    const { results } = await c.env.DB.prepare("SELECT * FROM users ORDER BY display_name COLLATE NOCASE").all<UserRow>();
    return c.json(results.map(toAdminUser));
  });

  admin.post("/users", async (c) => {
    const body = asObject(await c.req.json());
    const name = username(body);
    const displayName = optionalString(body, "displayName", "Anzeigename", 60) ?? name;
    const password = newPassword(body, "password");
    const isAdmin = optionalBoolean(body, "isAdmin") ?? false;

    const taken = await c.env.DB.prepare("SELECT 1 FROM users WHERE username = ?").bind(name).first();
    if (taken) return c.json({ error: "Dieser Benutzername ist schon vergeben." }, 409);

    const rec = await hashPassword(password);
    const id = crypto.randomUUID();
    await c.env.DB.prepare(
      `INSERT INTO users (id, username, display_name, password_algo, password_hash, password_salt, password_iterations,
                          is_admin, must_change_password, ics_token, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    )
      .bind(id, name, displayName, rec.algo, rec.hash, rec.salt, rec.iterations, isAdmin ? 1 : 0, randomToken(32), nowIso())
      .run();
    const user = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<UserRow>();
    return c.json(toAdminUser(user!), 201);
  });

  admin.patch("/users/:id", async (c) => {
    const id = c.req.param("id");
    const body = asObject(await c.req.json());
    const isAdmin = optionalBoolean(body, "isAdmin");
    const active = optionalBoolean(body, "active");
    const displayName = body.displayName !== undefined ? requiredString(body, "displayName", "Anzeigename", 60) : undefined;

    const target = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<UserRow>();
    if (!target) return c.json({ error: "Mitglied nicht gefunden." }, 404);
    const self = id === c.get("user").id;
    const activeAdmin = target.is_admin === 1 && target.deactivated_at === null;
    if (isAdmin === false && target.is_admin === 1) {
      if (self) throw new ValidationError("Du kannst dir die Admin-Rechte nicht selbst entziehen.");
      if (activeAdmin) await assertNotLastAdmin(c.env.DB);
    }
    const deactivate = active === false && target.deactivated_at === null;
    if (deactivate) {
      if (self) throw new ValidationError("Du kannst dich nicht selbst deaktivieren.");
      if (activeAdmin) await assertNotLastAdmin(c.env.DB);
    }

    const updated: UserRow = {
      ...target,
      display_name: displayName ?? target.display_name,
      is_admin: isAdmin === undefined ? target.is_admin : isAdmin ? 1 : 0,
      deactivated_at: active === undefined ? target.deactivated_at : active ? null : (target.deactivated_at ?? nowIso()),
    };
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE users SET display_name = ?, is_admin = ?, deactivated_at = ? WHERE id = ?").bind(
        updated.display_name,
        updated.is_admin,
        updated.deactivated_at,
        id,
      ),
      // A deactivated member is logged out everywhere at once.
      ...(deactivate ? [c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id)] : []),
    ]);
    return c.json(toAdminUser(updated));
  });

  admin.post("/users/:id/password", async (c) => {
    const id = c.req.param("id");
    const body = asObject(await c.req.json());
    const password = newPassword(body, "password");
    const rec = await hashPassword(password);
    const [result] = await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE users SET password_algo = ?, password_hash = ?, password_salt = ?, password_iterations = ?,
                must_change_password = 1 WHERE id = ?`,
      ).bind(rec.algo, rec.hash, rec.salt, rec.iterations, id),
      c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id),
    ]);
    if (result!.meta.changes === 0) return c.json({ error: "Mitglied nicht gefunden." }, 404);
    return c.json({ ok: true });
  });

  admin.delete("/users/:id", async (c) => {
    const id = c.req.param("id");
    if (id === c.get("user").id) throw new ValidationError("Du kannst dich nicht selbst löschen.");
    const target = await c.env.DB.prepare("SELECT is_admin, deactivated_at FROM users WHERE id = ?")
      .bind(id)
      .first<{ is_admin: number; deactivated_at: string | null }>();
    if (!target) return c.json({ error: "Mitglied nicht gefunden." }, 404);
    if (target.is_admin === 1 && target.deactivated_at === null) await assertNotLastAdmin(c.env.DB);
    await c.env.DB.prepare("DELETE FROM users WHERE id = ?").bind(id).run();
    return c.json({ ok: true });
  });

  api.route("/admin", admin);
}

/** Before an active admin loses admin rights or access: at least one other active admin must remain. */
async function assertNotLastAdmin(db: D1Database) {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM users WHERE is_admin = 1 AND deactivated_at IS NULL")
    .first<{ n: number }>();
  if ((row?.n ?? 0) <= 1) throw new ValidationError("Es muss mindestens ein Admin bleiben.");
}
