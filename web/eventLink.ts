// Direct links to an event: <app>/?termin=<id>. While an event's details are open the address bar shows this link,
// so it can be copied or shared with the browser's own share button; opening it shows the event (after login).
// The ICS feed builds the same link (worker/ics.ts).

export const EVENT_PARAM = "termin";

/** The link to an event, based on the current page address. */
export function eventUrl(id: string): string {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set(EVENT_PARAM, id);
  return url.toString();
}

/** The event id the page was opened with, if any. */
export function eventIdFromUrl(): string | null {
  return new URL(window.location.href).searchParams.get(EVENT_PARAM);
}

/** Removes the event id from the current history entry's address (the details dialog shows it again while open). */
export function clearEventIdFromUrl() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(EVENT_PARAM)) return;
  url.searchParams.delete(EVENT_PARAM);
  history.replaceState(history.state, "", url);
}
