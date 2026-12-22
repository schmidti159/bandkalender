// Types shared between the Worker API and the React frontend.

export type RsvpStatus = "yes" | "no" | "maybe";
export type EventStatus = "CONFIRMED" | "TENTATIVE" | "CANCELLED";

export const RSVP_STATUSES: readonly RsvpStatus[] = ["yes", "no", "maybe"];
export const EVENT_STATUSES: readonly EventStatus[] = ["CONFIRMED", "TENTATIVE", "CANCELLED"];

export const MIN_PASSWORD_LENGTH = 10;

export interface Me {
  id: string;
  username: string;
  displayName: string;
  isAdmin: boolean;
  mustChangePassword: boolean;
}

export interface Member {
  id: string;
  username: string;
  displayName: string;
}

export interface AdminUser extends Member {
  isAdmin: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  /** False for former members: they can't log in and don't appear in member lists, but stay in the statistics. */
  active: boolean;
}

/** A member who was at a gig. */
export interface AttendanceEntry {
  userId: string;
  displayName: string;
  /** Deactivated (former) member. */
  former: boolean;
}

export interface Rsvp {
  userId: string;
  status: RsvpStatus;
  comment: string | null;
  updatedAt: string;
}

/**
 * A calendar event, aligned with the iCalendar VEVENT.
 * Timed events: `start`/`end` are ISO 8601 UTC timestamps.
 * All-day events: `start`/`end` are `YYYY-MM-DD`, `end` is exclusive.
 */
export interface CalendarEvent {
  id: string;
  /** Short code for the direct link /termin/<code>; null only for events created during a deployment's migration. */
  code: string | null;
  summary: string;
  description: string | null;
  location: string | null;
  url: string | null;
  start: string;
  end: string;
  allDay: boolean;
  timeZone: string;
  status: EventStatus;
  categories: string[];
  /** A gig (Auftritt): attendance can be recorded and counts in the statistics. */
  isGig: boolean;
  /** Who was at the gig; null while attendance hasn't been recorded (which is not "nobody was there"). */
  attendance: AttendanceEntry[] | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  sequence: number;
  rsvps: Rsvp[];
}

/** Body for creating or updating an event. */
export interface EventInput {
  summary: string;
  description?: string | null;
  location?: string | null;
  url?: string | null;
  start: string;
  end: string;
  allDay: boolean;
  status?: EventStatus;
  categories?: string[];
  isGig?: boolean;
}

/** Attendance statistics for gigs whose local start date lies in [from, to] (both inclusive, YYYY-MM-DD). */
export interface AttendanceStats {
  from: string;
  to: string;
  /** Gigs in the range (cancelled ones excluded), in order of time. */
  gigs: AttendanceStatsGig[];
  /** Of those, gigs whose attendance has been recorded. */
  recordedGigs: number;
  /** Sum of all members' attendances. */
  totalAttendances: number;
  /** Active members (also with 0) and former members with at least one attendance, most attendances first. */
  members: AttendanceStatsMember[];
}

export interface AttendanceStatsGig extends Pick<CalendarEvent, "id" | "code" | "summary" | "start" | "allDay"> {
  /** Who was there; null while attendance hasn't been recorded. */
  attendees: string[] | null;
}

export interface AttendanceStatsMember {
  userId: string;
  displayName: string;
  former: boolean;
  count: number;
  /** count / recordedGigs: the part of the recorded gigs the member was at (0 when none are recorded). */
  share: number;
}

export interface ApiError {
  error: string;
}
