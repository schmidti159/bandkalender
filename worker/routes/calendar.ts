import type { Hono } from "hono";
import type { AppEnv } from "../auth";
import { listMembers, loadEvents } from "../db";
import { appName, linkOrigin } from "../config";
import { buildCalendar } from "../ics";

const FEED_HISTORY_DAYS = 90;

/** Read-only ICS subscription feed: GET /calendar/<token>.ics (no session; the token is the secret). */
export function registerCalendarRoutes(app: Hono<AppEnv>) {
  app.get("/calendar/:file", async (c) => {
    const file = c.req.param("file");
    const match = /^([A-Za-z0-9_-]{20,})\.ics$/.exec(file);
    if (!match) return c.text("Not found", 404);
    const user = await c.env.DB.prepare("SELECT id FROM users WHERE ics_token = ? AND deactivated_at IS NULL").bind(match[1]).first<{ id: string }>();
    if (!user) return c.text("Not found", 404);

    const from = new Date(Date.now() - FEED_HISTORY_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const [events, members] = await Promise.all([loadEvents(c.env.DB, { from }), listMembers(c.env.DB)]);
    const body = buildCalendar({
      events,
      members,
      subscriberId: user.id,
      appUrl: linkOrigin(c.env, c.req.url) + "/",
      calendarName: appName(c.env),
    });
    return c.body(body, 200, {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="kalender.ics"',
      "Cache-Control": "private, max-age=300",
    });
  });
}
