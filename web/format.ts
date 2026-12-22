import dayjs from "dayjs";
import "dayjs/locale/de";
import type { CalendarEvent, EventStatus, RsvpStatus } from "../shared/types";

dayjs.locale("de");

export const RSVP_LABEL: Record<RsvpStatus, string> = { yes: "Zusage", no: "Absage", maybe: "Vielleicht" };
export const RSVP_GROUP_LABEL: Record<RsvpStatus, string> = { yes: "Zusagen", no: "Absagen", maybe: "Vielleicht" };
export const RSVP_COLOR = { yes: "success", no: "error", maybe: "warning" } as const;

export const STATUS_LABEL: Record<EventStatus, string> = {
  CONFIRMED: "Bestätigt",
  TENTATIVE: "Vorläufig",
  CANCELLED: "Abgesagt",
};

/** Human-readable German date/time range, e.g. "Fr., 12. Dez. 2026 · 20:00–23:00 Uhr". */
export function formatEventRange(event: Pick<CalendarEvent, "start" | "end" | "allDay">): string {
  if (event.allDay) {
    const start = dayjs(event.start);
    const lastDay = dayjs(event.end).subtract(1, "day");
    if (!lastDay.isAfter(start, "day")) return `${start.format("dd., D. MMM YYYY")} · ganztägig`;
    return `${start.format("dd., D. MMM")} – ${lastDay.format("dd., D. MMM YYYY")} · ganztägig`;
  }
  const start = dayjs(event.start);
  const end = dayjs(event.end);
  if (start.isSame(end, "day")) {
    return `${start.format("dd., D. MMM YYYY")} · ${start.format("HH:mm")}–${end.format("HH:mm")} Uhr`;
  }
  return `${start.format("dd., D. MMM YYYY, HH:mm")} – ${end.format("dd., D. MMM YYYY, HH:mm")} Uhr`;
}

/** True if the event has not ended yet. */
export function isUpcoming(event: Pick<CalendarEvent, "end" | "allDay">): boolean {
  // All-day events have an exclusive end date: an event ending "tomorrow" is still running today.
  return event.allDay ? dayjs(event.end).isAfter(dayjs(), "day") : dayjs(event.end).isAfter(dayjs());
}

/**
 * True for gigs whose attendance can be recorded: not cancelled and the gig's day has come (today or earlier), so
 * it works on the evening itself. Dates are compared in the browser's time zone (the band's).
 */
export function canRecordAttendance(event: Pick<CalendarEvent, "isGig" | "status" | "start">): boolean {
  return event.isGig && event.status !== "CANCELLED" && !dayjs(event.start).isAfter(dayjs(), "day");
}
