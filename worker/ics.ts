// Pure iCalendar (RFC 5545) builder for the read-only subscription feed.
import type { CalendarEvent, Member, RsvpStatus } from "../shared/types";

export const DEFAULT_APP_NAME = "Bandkalender";
export const UID_DOMAIN = "bandkalender";

/** Escapes a TEXT value (RFC 5545 §3.3.11). */
export function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** Parameter values may not contain DQUOTE or control chars; always quote them. */
function quoteParam(value: string): string {
  return `"${value.replace(/["\r\n]/g, "").replace(/[\x00-\x1f]/g, "")}"`;
}

/** Folds a content line at 75 octets without splitting UTF-8 sequences (RFC 5545 §3.1). */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let currentBytes = 0;
  let limit = 75;
  for (const ch of line) {
    const bytes = encoder.encode(ch).length;
    if (currentBytes + bytes > limit) {
      parts.push(current);
      current = "";
      currentBytes = 0;
      limit = 74; // continuation lines start with a space
    }
    current += ch;
    currentBytes += bytes;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

/** 2026-11-24T18:30:00.000Z → 20261124T183000Z */
export function formatUtc(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** 2026-11-24 → 20261124 */
export function formatDate(date: string): string {
  return date.replace(/-/g, "");
}

const PARTSTAT: Record<RsvpStatus, string> = { yes: "ACCEPTED", no: "DECLINED", maybe: "TENTATIVE" };
const ANSWER_LABEL: Record<RsvpStatus, string> = { yes: "Zusage", no: "Absage", maybe: "Vielleicht" };

export interface BuildCalendarOptions {
  events: CalendarEvent[];
  members: Member[];
  /** The member who owns the feed URL; their own answer is shown in the description. */
  subscriberId: string;
  /** The app's address ending in "/"; each event links to <appUrl>termin/<code>. */
  appUrl: string;
  /** Shown as the calendar's name in calendar apps (X-WR-CALNAME). */
  calendarName: string;
}

export function buildCalendar({ events, members, subscriberId, appUrl, calendarName }: BuildCalendarOptions): string {
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Bandkalender//DE",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escapeText(calendarName)}`,
    "X-WR-TIMEZONE:Europe/Berlin",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];

  for (const event of events) {
    const byUser = new Map(event.rsvps.map((r) => [r.userId, r]));
    const counts = { yes: 0, no: 0, maybe: 0 };
    for (const r of event.rsvps) counts[r.status]++;
    const open = members.filter((m) => !byUser.has(m.id)).length;
    const mine = byUser.get(subscriberId);

    const descriptionParts: string[] = [];
    if (event.description) descriptionParts.push(event.description, "");
    descriptionParts.push(`Deine Antwort: ${mine ? ANSWER_LABEL[mine.status] : "noch offen"}`);
    descriptionParts.push(`Zusagen ${counts.yes} · Absagen ${counts.no} · Vielleicht ${counts.maybe} · offen ${open}`);
    // Direct link: opens the event in the app (web/eventLink.ts).
    descriptionParts.push(
      event.code ? `${appUrl}termin/${event.code}` : `${appUrl}?termin=${encodeURIComponent(event.id)}`,
    );

    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${event.id}@${UID_DOMAIN}`);
    lines.push(`DTSTAMP:${formatUtc(event.updatedAt)}`);
    lines.push(`CREATED:${formatUtc(event.createdAt)}`);
    lines.push(`LAST-MODIFIED:${formatUtc(event.updatedAt)}`);
    lines.push(`SEQUENCE:${event.sequence}`);
    if (event.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${formatDate(event.start)}`);
      lines.push(`DTEND;VALUE=DATE:${formatDate(event.end)}`);
    } else {
      lines.push(`DTSTART:${formatUtc(event.start)}`);
      lines.push(`DTEND:${formatUtc(event.end)}`);
    }
    lines.push(`SUMMARY:${escapeText(event.summary)}`);
    lines.push(`DESCRIPTION:${escapeText(descriptionParts.join("\n"))}`);
    if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`);
    if (event.url) lines.push(`URL:${event.url}`);
    lines.push(`STATUS:${event.status}`);
    if (event.categories.length) lines.push(`CATEGORIES:${event.categories.map(escapeText).join(",")}`);
    lines.push("TRANSP:OPAQUE");
    for (const m of members) {
      const r = byUser.get(m.id);
      const partstat = r ? PARTSTAT[r.status] : "NEEDS-ACTION";
      lines.push(
        `ATTENDEE;CN=${quoteParam(m.displayName)};ROLE=REQ-PARTICIPANT;PARTSTAT=${partstat}:urn:uuid:${m.id}`,
      );
    }
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
