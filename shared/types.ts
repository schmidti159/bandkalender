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
}

export interface ApiError {
  error: string;
}
