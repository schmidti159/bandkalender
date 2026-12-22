// Row types and mapping helpers for D1.
import type { AdminUser, AttendanceEntry, CalendarEvent, EventStatus, Me, Member, Rsvp, RsvpStatus } from "../shared/types";

export interface UserRow {
  id: string;
  username: string;
  display_name: string;
  password_algo: string;
  password_hash: string;
  password_salt: string;
  password_iterations: number;
  is_admin: number;
  must_change_password: number;
  ics_token: string;
  created_at: string;
  deactivated_at: string | null;
}

export interface EventRow {
  id: string;
  code: string | null;
  summary: string;
  description: string | null;
  location: string | null;
  url: string | null;
  start_at: string;
  end_at: string;
  all_day: number;
  time_zone: string;
  status: EventStatus;
  categories: string;
  is_gig: number;
  attendance_recorded_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  sequence: number;
}

interface AttendanceRow {
  event_id: string;
  user_id: string;
  display_name: string;
  deactivated_at: string | null;
}

interface RsvpRow {
  event_id: string;
  user_id: string;
  status: RsvpStatus;
  comment: string | null;
  updated_at: string;
}

export const nowIso = () => new Date().toISOString();

export function toMe(u: UserRow): Me {
  return {
    id: u.id,
    username: u.username,
    displayName: u.display_name,
    isAdmin: u.is_admin === 1,
    mustChangePassword: u.must_change_password === 1,
  };
}

export function toMember(u: Pick<UserRow, "id" | "username" | "display_name">): Member {
  return { id: u.id, username: u.username, displayName: u.display_name };
}

export function toAdminUser(u: UserRow): AdminUser {
  return {
    ...toMember(u),
    isAdmin: u.is_admin === 1,
    mustChangePassword: u.must_change_password === 1,
    createdAt: u.created_at,
    active: u.deactivated_at === null,
  };
}

function parseCategories(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((c): c is string => typeof c === "string") : [];
  } catch {
    return [];
  }
}

function toEvent(row: EventRow, rsvps: Rsvp[], attendance: AttendanceEntry[]): CalendarEvent {
  return {
    id: row.id,
    code: row.code,
    summary: row.summary,
    description: row.description,
    location: row.location,
    url: row.url,
    start: row.start_at,
    end: row.end_at,
    allDay: row.all_day === 1,
    timeZone: row.time_zone,
    status: row.status,
    categories: parseCategories(row.categories),
    isGig: row.is_gig === 1,
    attendance: row.attendance_recorded_at === null ? null : attendance,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    sequence: row.sequence,
    rsvps,
  };
}

/**
 * Loads events (with their RSVPs) overlapping the optional range [from, to).
 * Dates are compared as strings; both storage formats (YYYY-MM-DD and ISO UTC)
 * sort correctly against an ISO boundary to within a day, which is fine for loading views.
 */
export async function loadEvents(
  db: D1Database,
  opts: { from?: string; to?: string; id?: string } = {},
): Promise<CalendarEvent[]> {
  const where: string[] = [];
  const params: string[] = [];
  if (opts.id) {
    where.push("id = ?");
    params.push(opts.id);
  }
  if (opts.from) {
    where.push("end_at > ?");
    params.push(opts.from);
  }
  if (opts.to) {
    where.push("start_at < ?");
    params.push(opts.to);
  }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const [events, rsvps, attendance] = await db.batch([
    db.prepare(`SELECT * FROM events ${clause} ORDER BY start_at`).bind(...params),
    db
      .prepare(`SELECT * FROM rsvps WHERE event_id IN (SELECT id FROM events ${clause})`)
      .bind(...params),
    db
      .prepare(
        `SELECT a.event_id, a.user_id, u.display_name, u.deactivated_at
           FROM attendance a JOIN users u ON u.id = a.user_id
          WHERE a.event_id IN (SELECT id FROM events ${clause})
          ORDER BY u.display_name COLLATE NOCASE`,
      )
      .bind(...params),
  ]);
  const rsvpsByEvent = new Map<string, Rsvp[]>();
  for (const r of (rsvps!.results ?? []) as unknown as RsvpRow[]) {
    const list = rsvpsByEvent.get(r.event_id) ?? [];
    list.push({ userId: r.user_id, status: r.status, comment: r.comment, updatedAt: r.updated_at });
    rsvpsByEvent.set(r.event_id, list);
  }
  const attendanceByEvent = new Map<string, AttendanceEntry[]>();
  for (const a of (attendance!.results ?? []) as unknown as AttendanceRow[]) {
    const list = attendanceByEvent.get(a.event_id) ?? [];
    list.push({ userId: a.user_id, displayName: a.display_name, former: a.deactivated_at !== null });
    attendanceByEvent.set(a.event_id, list);
  }
  return ((events!.results ?? []) as unknown as EventRow[]).map((e) =>
    toEvent(e, rsvpsByEvent.get(e.id) ?? [], attendanceByEvent.get(e.id) ?? []),
  );
}

/** Active members (former, deactivated members are left out). */
export async function listMembers(db: D1Database): Promise<Member[]> {
  const { results } = await db
    .prepare("SELECT id, username, display_name FROM users WHERE deactivated_at IS NULL ORDER BY display_name COLLATE NOCASE")
    .all<Pick<UserRow, "id" | "username" | "display_name">>();
  return results.map(toMember);
}
