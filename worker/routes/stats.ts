import type { Hono } from "hono";
import type { AttendanceStats, AttendanceStatsGig, AttendanceStatsMember } from "../../shared/types";
import type { AppEnv } from "../auth";
import { addDays, DEFAULT_TIME_ZONE, localStartDate } from "../dates";
import { ValidationError, isValidDate } from "../validate";

interface GigRow {
  id: string;
  code: string | null;
  summary: string;
  start_at: string;
  all_day: number;
  time_zone: string;
  attendance_recorded_at: string | null;
}

interface CountRow {
  event_id: string;
  user_id: string;
}

interface UserRow {
  id: string;
  display_name: string;
  deactivated_at: string | null;
}

/** Longest range one request may ask for (a few years is plenty for a band). */
const MAX_RANGE_DAYS = 366 * 10;

export function registerStatsRoutes(api: Hono<AppEnv>) {
  /**
   * Attendance per member over gigs whose local start date lies in [from, to] (inclusive). Cancelled gigs don't
   * count. Each member's share is their attendances divided by the gigs with recorded attendance in the range
   * (gigs still missing their attendance would otherwise lower everyone's share).
   */
  api.get("/stats/attendance", async (c) => {
    const from = c.req.query("from") ?? "";
    const to = c.req.query("to") ?? "";
    if (!isValidDate(from) || !isValidDate(to)) throw new ValidationError("Bitte einen gültigen Zeitraum angeben.");
    if (to < from) throw new ValidationError("Das Ende des Zeitraums liegt vor dem Beginn.");
    if (to > addDays(from, MAX_RANGE_DAYS)) throw new ValidationError("Der Zeitraum ist zu lang.");

    // Stored start values are YYYY-MM-DD (all-day) or ISO UTC. A day of margin on both sides catches every gig
    // whose local date is in the range; the exact local-date check happens below.
    const lower = addDays(from, -1);
    const upper = addDays(to, 2);
    const window = `is_gig = 1 AND status != 'CANCELLED' AND start_at >= ? AND start_at < ?`;
    const db = c.env.DB;
    const [gigResult, countResult, userResult] = await db.batch([
      db
        .prepare(
          `SELECT id, code, summary, start_at, all_day, time_zone, attendance_recorded_at
             FROM events WHERE ${window} ORDER BY start_at`,
        )
        .bind(lower, upper),
      db
        .prepare(`SELECT event_id, user_id FROM attendance WHERE event_id IN (SELECT id FROM events WHERE ${window})`)
        .bind(lower, upper),
      db.prepare("SELECT id, display_name, deactivated_at FROM users ORDER BY display_name COLLATE NOCASE"),
    ]);

    const gigs = ((gigResult!.results ?? []) as unknown as GigRow[]).filter((g) => {
      const date = localStartDate({ start: g.start_at, allDay: g.all_day === 1, timeZone: g.time_zone || DEFAULT_TIME_ZONE });
      return date >= from && date <= to;
    });
    const recorded = new Set(gigs.filter((g) => g.attendance_recorded_at !== null).map((g) => g.id));

    const counts = new Map<string, number>();
    const attendees = new Map<string, string[]>();
    for (const row of (countResult!.results ?? []) as unknown as CountRow[]) {
      if (!recorded.has(row.event_id)) continue;
      counts.set(row.user_id, (counts.get(row.user_id) ?? 0) + 1);
      attendees.set(row.event_id, [...(attendees.get(row.event_id) ?? []), row.user_id]);
    }
    const totalAttendances = [...counts.values()].reduce((sum, n) => sum + n, 0);

    const members: AttendanceStatsMember[] = ((userResult!.results ?? []) as unknown as UserRow[])
      .map((u) => {
        const count = counts.get(u.id) ?? 0;
        return {
          userId: u.id,
          displayName: u.display_name,
          former: u.deactivated_at !== null,
          count,
          share: recorded.size > 0 ? count / recorded.size : 0,
        };
      })
      // Former members only when they were at a gig in the range.
      .filter((m) => !m.former || m.count > 0)
      // Stable sort keeps the alphabetical order among equal counts.
      .sort((a, b) => b.count - a.count);

    const stats: AttendanceStats = {
      from,
      to,
      gigs: gigs.map(
        (g): AttendanceStatsGig => ({
          id: g.id,
          code: g.code,
          summary: g.summary,
          start: g.start_at,
          allDay: g.all_day === 1,
          attendees: recorded.has(g.id) ? (attendees.get(g.id) ?? []) : null,
        }),
      ),
      recordedGigs: recorded.size,
      totalAttendances,
      members,
    };
    return c.json(stats);
  });
}
