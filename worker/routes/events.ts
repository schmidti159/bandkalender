import type { Hono } from "hono";
import { type AppEnv, requireAdmin } from "../auth";
import { eventCode } from "../crypto";
import { localStartDate, today } from "../dates";
import { loadEvents, nowIso } from "../db";
import { ValidationError, asObject, eventInput, optionalString, rsvpStatus, type NormalizedEvent } from "../validate";

/** Most copies one duplicate request may create. */
export const MAX_DUPLICATES = 100;

/** Tries this many times to find unused event codes before giving up (a clash is already very unlikely once). */
const CODE_ATTEMPTS = 5;

function insertEvent(db: D1Database, id: string, code: string, e: NormalizedEvent, userId: string, now: string) {
  return db
    .prepare(
      `INSERT INTO events (id, code, summary, description, location, url, start_at, end_at, all_day, status,
                           categories, is_gig, created_by, created_at, updated_at, sequence)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    )
    .bind(
      id,
      code,
      e.summary,
      e.description,
      e.location,
      e.url,
      e.start,
      e.end,
      e.allDay ? 1 : 0,
      e.status,
      JSON.stringify(e.categories),
      e.isGig ? 1 : 0,
      userId,
      now,
      now,
    );
}

/**
 * Inserts events in one batch (all or nothing), each with a fresh code. If a code is already taken, the whole
 * batch is retried with new codes.
 */
async function insertEvents(db: D1Database, events: NormalizedEvent[], ids: string[], userId: string) {
  const now = nowIso();
  for (let attempt = 1; ; attempt++) {
    const codes = new Set<string>();
    while (codes.size < events.length) codes.add(eventCode());
    const list = [...codes];
    try {
      await db.batch(events.map((e, i) => insertEvent(db, ids[i]!, list[i]!, e, userId, now)));
      return;
    } catch (err) {
      if (attempt >= CODE_ATTEMPTS || !String(err).includes("events.code")) throw err;
    }
  }
}

export function registerEventRoutes(api: Hono<AppEnv>) {
  api.get("/events", async (c) => {
    const from = c.req.query("from") || undefined;
    const to = c.req.query("to") || undefined;
    return c.json(await loadEvents(c.env.DB, { from, to }));
  });

  api.get("/events/:id", async (c) => {
    const [event] = await loadEvents(c.env.DB, { id: c.req.param("id") });
    return event ? c.json(event) : c.json({ error: "Termin nicht gefunden." }, 404);
  });

  api.post("/events", async (c) => {
    const e = eventInput(await c.req.json());
    const id = crypto.randomUUID();
    await insertEvents(c.env.DB, [e], [id], c.get("user").id);
    const [event] = await loadEvents(c.env.DB, { id });
    return c.json(event, 201);
  });

  /**
   * Copies an event to other dates. The client sends the new start/end per copy (it computes them in the
   * band's local time zone, so 19:00 stays 19:00 across daylight-saving changes); everything else is taken
   * from the source event. RSVPs are not copied. All copies are inserted in one batch (all or nothing).
   */
  api.post("/events/:id/duplicate", async (c) => {
    const [source] = await loadEvents(c.env.DB, { id: c.req.param("id") });
    if (!source) return c.json({ error: "Termin nicht gefunden." }, 404);
    const body = asObject(await c.req.json());
    const occurrences = body.occurrences;
    if (!Array.isArray(occurrences) || occurrences.length === 0 || occurrences.length > MAX_DUPLICATES) {
      throw new ValidationError(`Bitte 1 bis ${MAX_DUPLICATES} Tage auswählen.`);
    }
    const copies = occurrences.map((o) => {
      const { start, end } = asObject(o);
      return eventInput({
        summary: source.summary,
        description: source.description,
        location: source.location,
        url: source.url,
        status: source.status,
        categories: source.categories,
        isGig: source.isGig,
        allDay: source.allDay,
        start,
        end,
      });
    });
    const ids = copies.map(() => crypto.randomUUID());
    await insertEvents(c.env.DB, copies, ids, c.get("user").id);
    return c.json({ ids }, 201);
  });

  api.put("/events/:id", async (c) => {
    const id = c.req.param("id");
    const e = eventInput(await c.req.json());
    const result = await c.env.DB.prepare(
      `UPDATE events SET summary = ?, description = ?, location = ?, url = ?, start_at = ?, end_at = ?, all_day = ?,
                         status = ?, categories = ?, is_gig = ?, updated_at = ?, sequence = sequence + 1
        WHERE id = ?`,
    )
      .bind(
        e.summary,
        e.description,
        e.location,
        e.url,
        e.start,
        e.end,
        e.allDay ? 1 : 0,
        e.status,
        JSON.stringify(e.categories),
        e.isGig ? 1 : 0,
        nowIso(),
        id,
      )
      .run();
    if (result.meta.changes === 0) return c.json({ error: "Termin nicht gefunden." }, 404);
    const [event] = await loadEvents(c.env.DB, { id });
    return c.json(event);
  });

  api.delete("/events/:id", async (c) => {
    const result = await c.env.DB.prepare("DELETE FROM events WHERE id = ?").bind(c.req.param("id")).run();
    if (result.meta.changes === 0) return c.json({ error: "Termin nicht gefunden." }, 404);
    return c.json({ ok: true });
  });

  /**
   * Records who was at a gig (admins only), replacing the previous list. Possible from the gig's local date on, so
   * it can be done on the evening itself. An empty list is valid: it means nobody was there.
   */
  api.put("/events/:id/attendance", requireAdmin, async (c) => {
    const id = c.req.param("id");
    const body = asObject(await c.req.json());
    const userIds = body.userIds;
    if (!Array.isArray(userIds) || userIds.some((u) => typeof u !== "string") || userIds.length > 200) {
      throw new ValidationError("Die Liste der Anwesenden ist ungültig.");
    }
    const present = [...new Set(userIds as string[])];
    const [event] = await loadEvents(c.env.DB, { id });
    if (!event) return c.json({ error: "Termin nicht gefunden." }, 404);
    if (!event.isGig) throw new ValidationError("Anwesenheit gibt es nur bei Auftritten.");
    if (event.status === "CANCELLED") throw new ValidationError("Der Auftritt ist abgesagt.");
    if (localStartDate(event) > today(event.timeZone)) {
      throw new ValidationError("Die Anwesenheit kann erst ab dem Tag des Auftritts erfasst werden.");
    }
    if (present.length > 0) {
      const known = await c.env.DB.prepare(
        `SELECT COUNT(*) AS n FROM users WHERE id IN (SELECT value FROM json_each(?))`,
      )
        .bind(JSON.stringify(present))
        .first<{ n: number }>();
      if ((known?.n ?? 0) !== present.length) throw new ValidationError("Unbekanntes Mitglied in der Liste.");
    }
    const now = nowIso();
    const recordedBy = c.get("user").id;
    await c.env.DB.batch([
      c.env.DB.prepare("DELETE FROM attendance WHERE event_id = ?").bind(id),
      ...present.map((userId) =>
        c.env.DB.prepare("INSERT INTO attendance (event_id, user_id, recorded_by, recorded_at) VALUES (?, ?, ?, ?)").bind(
          id,
          userId,
          recordedBy,
          now,
        ),
      ),
      c.env.DB.prepare("UPDATE events SET attendance_recorded_at = ? WHERE id = ?").bind(now, id),
    ]);
    const [updated] = await loadEvents(c.env.DB, { id });
    return c.json(updated);
  });

  // Always writes the caller's own RSVP — there is no way to answer for someone else.
  api.put("/events/:id/rsvp", async (c) => {
    const id = c.req.param("id");
    const body = asObject(await c.req.json());
    const status = rsvpStatus(body);
    const comment = optionalString(body, "comment", "Kommentar", 300);
    const exists = await c.env.DB.prepare("SELECT 1 FROM events WHERE id = ?").bind(id).first();
    if (!exists) return c.json({ error: "Termin nicht gefunden." }, 404);
    await c.env.DB.prepare(
      `INSERT INTO rsvps (event_id, user_id, status, comment, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(event_id, user_id) DO UPDATE SET status = excluded.status, comment = excluded.comment,
                                                    updated_at = excluded.updated_at`,
    )
      .bind(id, c.get("user").id, status, comment, nowIso())
      .run();
    const [event] = await loadEvents(c.env.DB, { id });
    return c.json(event);
  });
}
