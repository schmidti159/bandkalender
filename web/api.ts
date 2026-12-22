// Small fetch wrapper for the JSON API.
import type {
  AdminUser,
  AttendanceStats,
  CalendarEvent,
  EventInput,
  Me,
  Member,
  RsvpStatus,
} from "../shared/types";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

let onUnauthorized: () => void = () => {};
/** Called whenever the API answers 401 (session expired / logged out). */
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, credentials: "same-origin", headers: {} };
  if (method !== "GET") {
    // Every state-changing request is JSON (the server rejects anything else as CSRF protection).
    init.headers = { "content-type": "application/json" };
    init.body = JSON.stringify(body ?? {});
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError("Keine Verbindung zum Server.", 0);
  }
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && path !== "/login") onUnauthorized();
    const message =
      data && typeof data === "object" && "error" in data && typeof data.error === "string"
        ? data.error
        : `Fehler ${res.status}`;
    throw new ApiError(message, res.status);
  }
  return data as T;
}

export const api = {
  config: () => request<{ appName: string }>("GET", "/config"),
  login: (username: string, password: string) => request<Me>("POST", "/login", { username, password }),
  logout: () => request<{ ok: true }>("POST", "/logout"),
  me: () => request<Me>("GET", "/me"),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<Me>("POST", "/me/password", { currentPassword, newPassword }),
  icsUrl: () => request<{ url: string }>("GET", "/me/ics"),
  regenerateIcsUrl: () => request<{ url: string }>("POST", "/me/ics/regenerate"),

  members: () => request<Member[]>("GET", "/members"),
  /** Change counter of the shared data; cheap to poll for live updates. */
  version: () => request<{ version: number }>("GET", "/version"),

  events: () => request<CalendarEvent[]>("GET", "/events"),
  createEvent: (input: EventInput) => request<CalendarEvent>("POST", "/events", input),
  updateEvent: (id: string, input: EventInput) => request<CalendarEvent>("PUT", `/events/${id}`, input),
  duplicateEvent: (id: string, occurrences: { start: string; end: string }[]) =>
    request<{ ids: string[] }>("POST", `/events/${id}/duplicate`, { occurrences }),
  deleteEvent: (id: string) => request<{ ok: true }>("DELETE", `/events/${id}`),
  rsvp: (id: string, status: RsvpStatus, comment: string | null) =>
    request<CalendarEvent>("PUT", `/events/${id}/rsvp`, { status, comment }),
  /** Admins only: who was at the gig (replaces the previous list). */
  setAttendance: (id: string, userIds: string[]) =>
    request<CalendarEvent>("PUT", `/events/${id}/attendance`, { userIds }),
  /** Attendance per member for gigs whose local date lies in [from, to] (YYYY-MM-DD, inclusive). */
  attendanceStats: (from: string, to: string) =>
    request<AttendanceStats>("GET", `/stats/attendance?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),

  adminUsers: () => request<AdminUser[]>("GET", "/admin/users"),
  adminCreateUser: (input: { username: string; displayName: string; password: string; isAdmin: boolean }) =>
    request<AdminUser>("POST", "/admin/users", input),
  adminUpdateUser: (id: string, input: { displayName?: string; isAdmin?: boolean }) =>
    request<AdminUser>("PATCH", `/admin/users/${id}`, input),
  /** Deactivate (former member: no login, kept in the statistics) or reactivate a member. */
  setUserActive: (id: string, active: boolean) => request<AdminUser>("PATCH", `/admin/users/${id}`, { active }),
  adminResetPassword: (id: string, password: string) =>
    request<{ ok: true }>("POST", `/admin/users/${id}/password`, { password }),
  adminDeleteUser: (id: string) => request<{ ok: true }>("DELETE", `/admin/users/${id}`),
};

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Unbekannter Fehler.";
}
