// Direct links to an event: <app>/termin/<code> (code: 6 characters, see worker/crypto.ts eventCode()). While an
// event's details are open the address bar shows this link, so it can be copied or shared with the browser's own
// share button; opening it shows the event (after login). The ICS feed builds the same link (worker/ics.ts).
// Older links of the form <app>/?termin=<id> keep working.
import type { CalendarEvent } from "../shared/types";

const PATH_PREFIX = "/termin/";
const LEGACY_PARAM = "termin";

/** The link to an event. */
export function eventUrl(event: Pick<CalendarEvent, "id" | "code">): string {
  const origin = window.location.origin;
  // Events created while a deployment ran its migration may have no code yet: they keep the id link.
  return event.code ? `${origin}${PATH_PREFIX}${event.code}` : `${origin}/?${LEGACY_PARAM}=${encodeURIComponent(event.id)}`;
}

export type EventLink = { code: string } | { id: string };

/** The event the page was opened for, if its address is a direct link. */
export function eventLinkFromUrl(): EventLink | null {
  const url = new URL(window.location.href);
  if (url.pathname.startsWith(PATH_PREFIX)) {
    const code = url.pathname.slice(PATH_PREFIX.length).replace(/\/+$/, "").toLowerCase();
    if (code) return { code };
  }
  const id = url.searchParams.get(LEGACY_PARAM);
  return id ? { id } : null;
}

export function findLinkedEvent(events: CalendarEvent[], link: EventLink): CalendarEvent | undefined {
  return "code" in link ? events.find((e) => e.code === link.code) : events.find((e) => e.id === link.id);
}

/** Turns the current history entry's address back into the plain app address (the dialog shows the link). */
export function clearEventLinkFromUrl() {
  if (eventLinkFromUrl() === null) return;
  history.replaceState(history.state, "", "/");
}
