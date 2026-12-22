// Calendar dates in the band's time zone. Gigs count by their local date: one at 0:30 on 1 January belongs to the
// new year, although it starts on 31 December in UTC.

export const DEFAULT_TIME_ZONE = "Europe/Berlin";

const formatters = new Map<string, Intl.DateTimeFormat>();

/** YYYY-MM-DD of an instant in a time zone. */
export function dateInZone(instant: Date, timeZone: string): string {
  let f = formatters.get(timeZone);
  if (!f) {
    // en-CA formats as YYYY-MM-DD.
    f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    formatters.set(timeZone, f);
  }
  return f.format(instant);
}

/** Local start date (YYYY-MM-DD) of an event: all-day events store it as is, timed ones as UTC instant. */
export function localStartDate(event: { start: string; allDay: boolean; timeZone: string }): string {
  return event.allDay ? event.start : dateInZone(new Date(event.start), event.timeZone || DEFAULT_TIME_ZONE);
}

/** Today's date (YYYY-MM-DD) in a time zone. */
export function today(timeZone = DEFAULT_TIME_ZONE): string {
  return dateInZone(new Date(), timeZone);
}

/** Adds days to a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
