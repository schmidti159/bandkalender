import ICAL from "ical.js";
import { describe, expect, it } from "vitest";
import type { CalendarEvent, Member } from "../shared/types";
import { buildCalendar, escapeText, foldLine, formatUtc } from "../worker/ics";

const members: Member[] = [
  { id: "11111111-1111-4111-8111-111111111111", username: "anna", displayName: "Anna" },
  { id: "22222222-2222-4222-8222-222222222222", username: "bert", displayName: 'Bert "Bass"' },
  { id: "33333333-3333-4333-8333-333333333333", username: "cleo", displayName: "Cleo" },
];

function event(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: "e1",
    code: "gig234",
    summary: "Gig; im Club, Hamburg",
    description: "Soundcheck 17 Uhr\nBackline vor Ort",
    location: "Club \\ Bar",
    url: "https://example.org/gig",
    start: "2026-12-12T19:00:00.000Z",
    end: "2026-12-12T23:00:00.000Z",
    allDay: false,
    timeZone: "Europe/Berlin",
    status: "CONFIRMED",
    categories: ["Gig", "Club"],
    isGig: true,
    attendance: null,
    createdBy: members[0]!.id,
    createdAt: "2026-11-01T10:00:00.000Z",
    updatedAt: "2026-11-02T10:00:00.000Z",
    sequence: 2,
    rsvps: [
      { userId: members[0]!.id, status: "yes", comment: null, updatedAt: "2026-11-02T10:00:00.000Z" },
      { userId: members[1]!.id, status: "no", comment: null, updatedAt: "2026-11-02T10:00:00.000Z" },
    ],
    ...overrides,
  };
}

function parse(text: string) {
  return new ICAL.Component(ICAL.parse(text));
}

describe("ics helpers", () => {
  it("escapes text values", () => {
    expect(escapeText("a;b,c\\d\ne")).toBe("a\\;b\\,c\\\\d\\ne");
  });

  it("folds long lines at 75 octets without breaking UTF-8 characters", () => {
    const line = "DESCRIPTION:" + "ä".repeat(100);
    const folded = foldLine(line).split("\r\n");
    expect(folded.length).toBeGreaterThan(1);
    for (const part of folded) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
    expect(folded.map((p, i) => (i === 0 ? p : p.slice(1))).join("")).toBe(line);
  });

  it("formats UTC timestamps", () => {
    expect(formatUtc("2026-12-12T19:05:09.000Z")).toBe("20261212T190509Z");
  });
});

describe("buildCalendar", () => {
  it("produces a parseable calendar with escaped fields, attendees and the subscriber's answer", () => {
    const text = buildCalendar({ events: [event()], members, subscriberId: members[1]!.id, appUrl: "https://app.test/", calendarName: "Testkalender" });
    expect(text.endsWith("\r\n")).toBe(true);
    expect(text).not.toMatch(/[^\r]\n/);

    const cal = parse(text);
    expect(cal.getFirstPropertyValue("x-wr-calname")).toBe("Testkalender");
    const vevent = cal.getFirstSubcomponent("vevent")!;
    const ev = new ICAL.Event(vevent);
    expect(ev.uid).toBe("e1@bandkalender");
    expect(ev.summary).toBe("Gig; im Club, Hamburg");
    expect(ev.location).toBe("Club \\ Bar");
    expect(ev.sequence).toBe(2);
    expect(ev.startDate.toJSDate().toISOString()).toBe("2026-12-12T19:00:00.000Z");
    expect(ev.endDate.toJSDate().toISOString()).toBe("2026-12-12T23:00:00.000Z");
    expect(vevent.getFirstPropertyValue("status")).toBe("CONFIRMED");

    const description = String(vevent.getFirstPropertyValue("description"));
    expect(description).toContain("Soundcheck 17 Uhr\nBackline vor Ort");
    expect(description).toContain("Deine Antwort: Absage");
    expect(description).toContain("Zusagen 1 · Absagen 1 · Vielleicht 0 · offen 1");
    expect(description).toContain("https://app.test/termin/gig234");

    const attendees = vevent.getAllProperties("attendee").map((p) => [p.getParameter("cn"), p.getParameter("partstat")]);
    expect(attendees).toEqual([
      ["Anna", "ACCEPTED"],
      ["Bert Bass", "DECLINED"],
      ["Cleo", "NEEDS-ACTION"],
    ]);
  });

  it("emits all-day events as DATE values", () => {
    const text = buildCalendar({
      events: [event({ allDay: true, start: "2026-12-05", end: "2026-12-07", rsvps: [] })],
      members,
      subscriberId: members[2]!.id,
      appUrl: "https://app.test/",
      calendarName: "Testkalender",
    });
    expect(text).toContain("DTSTART;VALUE=DATE:20261205");
    expect(text).toContain("DTEND;VALUE=DATE:20261207");
    const ev = new ICAL.Event(parse(text).getFirstSubcomponent("vevent")!);
    expect(ev.startDate.isDate).toBe(true);
    expect(String(ev.description)).toContain("Deine Antwort: noch offen");
  });
});
