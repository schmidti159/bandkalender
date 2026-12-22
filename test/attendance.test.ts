import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import type { AdminUser, AttendanceStats, CalendarEvent, EventInput, Member } from "../shared/types";
import { addDays, today } from "../worker/dates";
import { call, login, resetDb, seedUser } from "./helpers";

beforeEach(resetDb);

async function createEvent(cookie: string, input: Partial<EventInput> & Pick<EventInput, "start" | "end">) {
  const res = await call("/api/events", { body: { summary: "Auftritt im Club", allDay: false, isGig: true, ...input }, cookie });
  expect(res.status).toBe(201);
  return (await res.json()) as CalendarEvent;
}

const setAttendance = (cookie: string, id: string, userIds: string[]) =>
  call(`/api/events/${id}/attendance`, { method: "PUT", body: { userIds }, cookie });

const stats = async (cookie: string, from: string, to: string) => {
  const res = await call(`/api/stats/attendance?from=${from}&to=${to}`, { cookie });
  expect(res.status).toBe(200);
  return (await res.json()) as AttendanceStats;
};

describe("migration 0004", () => {
  it("marks existing events with the category Auftritt as gigs", async () => {
    const migration = env.TEST_MIGRATIONS.find((m) => m.name.startsWith("0004"))!;
    const update = migration.queries.find((q) => q.trim().startsWith("UPDATE events SET is_gig"))!;
    const insert = (id: string, categories: string) =>
      env.DB.prepare(
        `INSERT INTO events (id, summary, start_at, end_at, categories, created_at, updated_at)
         VALUES (?, 'x', '2026-05-01', '2026-05-02', ?, '2026-01-01', '2026-01-01')`,
      ).bind(id, categories);
    await env.DB.batch([
      insert("gig", '["Club", " auftritt "]'),
      insert("probe", '["Probe"]'),
      insert("none", "[]"),
      insert("broken", "not json"),
    ]);
    await env.DB.prepare(update).run();
    const { results } = await env.DB.prepare("SELECT id, is_gig FROM events ORDER BY id").all<{ id: string; is_gig: number }>();
    expect(Object.fromEntries(results.map((r) => [r.id, r.is_gig]))).toEqual({ broken: 0, gig: 1, none: 0, probe: 0 });
  });
});

describe("gigs and attendance", () => {
  it("stores the gig flag, also when editing and duplicating", async () => {
    await seedUser("anna");
    const cookie = await login("anna");
    const gig = await createEvent(cookie, { start: "2026-06-01T18:00:00.000Z", end: "2026-06-01T21:00:00.000Z" });
    expect(gig).toMatchObject({ isGig: true, attendance: null });

    const edited = (await (
      await call(`/api/events/${gig.id}`, {
        method: "PUT",
        body: { summary: "Probe", start: gig.start, end: gig.end, allDay: false, isGig: false },
        cookie,
      })
    ).json()) as CalendarEvent;
    expect(edited.isGig).toBe(false);

    await call(`/api/events/${gig.id}`, { method: "PUT", body: { summary: "Auftritt", start: gig.start, end: gig.end, allDay: false, isGig: true }, cookie });
    const dup = await call(`/api/events/${gig.id}/duplicate`, {
      body: { occurrences: [{ start: "2026-07-01T18:00:00.000Z", end: "2026-07-01T21:00:00.000Z" }] },
      cookie,
    });
    const { ids } = (await dup.json()) as { ids: string[] };
    const copy = (await (await call(`/api/events/${ids[0]}`, { cookie })).json()) as CalendarEvent;
    expect(copy.isGig).toBe(true);
  });

  it("lets only admins record attendance, and replaces the list", async () => {
    const chef = await seedUser("chef", { isAdmin: true });
    const anna = await seedUser("anna");
    const bert = await seedUser("bert");
    const admin = await login("chef");
    const member = await login("anna");
    const gig = await createEvent(admin, { start: "2026-03-01T19:00:00.000Z", end: "2026-03-01T22:00:00.000Z" });

    expect((await setAttendance(member, gig.id, [anna.id])).status).toBe(403);

    const first = await setAttendance(admin, gig.id, [anna.id, bert.id, anna.id]);
    expect(first.status).toBe(200);
    const recorded = (await first.json()) as CalendarEvent;
    expect(recorded.attendance?.map((a) => a.displayName)).toEqual(["Anna", "Bert"]);

    const replaced = (await (await setAttendance(admin, gig.id, [chef.id])).json()) as CalendarEvent;
    expect(replaced.attendance?.map((a) => a.userId)).toEqual([chef.id]);

    // Nobody there is a valid answer and differs from "not recorded".
    const empty = (await (await setAttendance(admin, gig.id, [])).json()) as CalendarEvent;
    expect(empty.attendance).toEqual([]);

    expect((await setAttendance(admin, gig.id, ["unknown-user"])).status).toBe(400);
  });

  it("allows recording from the gig's day on, not before, not for cancelled gigs or other events", async () => {
    await seedUser("chef", { isAdmin: true });
    const admin = await login("chef");
    const anna = await seedUser("anna");
    const day = today();

    // Tonight (22:30 or 23:30 Berlin time): already allowed in the afternoon of the same day.
    const tonight = await createEvent(admin, { start: `${day}T21:30:00.000Z`, end: `${day}T22:00:00.000Z` });
    expect((await setAttendance(admin, tonight.id, [anna.id])).status).toBe(200);

    const tomorrow = await createEvent(admin, { start: addDays(day, 1), end: addDays(day, 2), allDay: true });
    expect((await setAttendance(admin, tomorrow.id, [anna.id])).status).toBe(400);

    const cancelled = await createEvent(admin, { start: "2026-02-01", end: "2026-02-02", allDay: true, status: "CANCELLED" });
    expect((await setAttendance(admin, cancelled.id, [anna.id])).status).toBe(400);

    const rehearsal = await createEvent(admin, { start: "2026-02-03", end: "2026-02-04", allDay: true, isGig: false });
    expect((await setAttendance(admin, rehearsal.id, [anna.id])).status).toBe(400);
  });
});

describe("attendance statistics", () => {
  it("counts per member over the local dates of the range, with shares of the recorded gigs", async () => {
    const chef = await seedUser("chef", { isAdmin: true });
    const anna = await seedUser("anna");
    const bert = await seedUser("bert");
    const admin = await login("chef");

    // 31 Dec 2025 19:00 Berlin: counts for 2025. 1 Jan 2026 00:30 Berlin (still 31 Dec in UTC): counts for 2026.
    const newYearsEve = await createEvent(admin, { start: "2025-12-31T18:00:00.000Z", end: "2025-12-31T22:00:00.000Z" });
    const afterMidnight = await createEvent(admin, { start: "2025-12-31T23:30:00.000Z", end: "2026-01-01T01:00:00.000Z" });
    const summer = await createEvent(admin, { start: "2026-07-04", end: "2026-07-05", allDay: true });
    const unrecorded = await createEvent(admin, { start: "2026-08-01T17:00:00.000Z", end: "2026-08-01T20:00:00.000Z" });
    await createEvent(admin, { start: "2026-09-01", end: "2026-09-02", allDay: true, status: "CANCELLED" });
    await createEvent(admin, { start: "2026-09-02", end: "2026-09-03", allDay: true, isGig: false });

    await setAttendance(admin, newYearsEve.id, [anna.id, bert.id, chef.id]);
    await setAttendance(admin, afterMidnight.id, [anna.id, bert.id]);
    await setAttendance(admin, summer.id, [anna.id]);

    const member = await login("bert");
    const year = await stats(member, "2026-01-01", "2026-12-31");
    expect(year).toMatchObject({ recordedGigs: 2, totalAttendances: 3 });
    // Per gig, in order of time: who was there, null while not recorded.
    expect(year.gigs.map((g) => [g.id, g.attendees?.sort() ?? null])).toEqual([
      [afterMidnight.id, [anna.id, bert.id].sort()],
      [summer.id, [anna.id]],
      [unrecorded.id, null],
    ]);
    expect(year.members.map((m) => [m.displayName, m.count])).toEqual([
      ["Anna", 2],
      ["Bert", 1],
      ["Chef", 0],
    ]);
    // Share = attendances / recorded gigs (2): the unrecorded gig doesn't lower it.
    expect(year.members.map((m) => m.share)).toEqual([1, 0.5, 0]);

    const lastYear = await stats(member, "2025-01-01", "2025-12-31");
    expect(lastYear).toMatchObject({ recordedGigs: 1, totalAttendances: 3 });
    expect(lastYear.gigs.map((g) => g.id)).toEqual([newYearsEve.id]);
  });

  it("keeps former members in the statistics while they were at a gig in the range", async () => {
    await seedUser("chef", { isAdmin: true });
    const anna = await seedUser("anna");
    const admin = await login("chef");
    const gig = await createEvent(admin, { start: "2026-04-01", end: "2026-04-02", allDay: true });
    await setAttendance(admin, gig.id, [anna.id]);
    await call(`/api/admin/users/${anna.id}`, { method: "PATCH", body: { active: false }, cookie: admin });

    const year = await stats(admin, "2026-01-01", "2026-12-31");
    expect(year.members.find((m) => m.userId === anna.id)).toMatchObject({ former: true, count: 1, share: 1 });
    const event = (await (await call(`/api/events/${gig.id}`, { cookie: admin })).json()) as CalendarEvent;
    expect(event.attendance).toEqual([{ userId: anna.id, displayName: "Anna", former: true }]);

    const otherYear = await stats(admin, "2027-01-01", "2027-12-31");
    expect(otherYear.members.some((m) => m.userId === anna.id)).toBe(false);
  });

  it("rejects invalid ranges", async () => {
    await seedUser("anna");
    const cookie = await login("anna");
    expect((await call("/api/stats/attendance?from=2026-12-31&to=2026-01-01", { cookie })).status).toBe(400);
    expect((await call("/api/stats/attendance?from=2026-13-01&to=2026-12-31", { cookie })).status).toBe(400);
    expect((await call("/api/stats/attendance", { cookie })).status).toBe(400);
  });
});

describe("deactivated members", () => {
  it("can't log in or use sessions or the calendar feed until reactivated", async () => {
    await seedUser("chef", { isAdmin: true });
    const anna = await seedUser("anna");
    const admin = await login("chef");
    const annaCookie = await login("anna");

    const res = await call(`/api/admin/users/${anna.id}`, { method: "PATCH", body: { active: false }, cookie: admin });
    expect(((await res.json()) as AdminUser).active).toBe(false);

    expect((await call("/api/me", { cookie: annaCookie })).status).toBe(401);
    expect((await call("/api/login", { body: { username: "anna", password: "geheim-geheim-123" } })).status).toBe(401);
    expect((await call(`/calendar/${anna.icsToken}.ics`)).status).toBe(404);
    const members = (await (await call("/api/members", { cookie: admin })).json()) as Member[];
    expect(members.map((m) => m.username)).toEqual(["chef"]);

    await call(`/api/admin/users/${anna.id}`, { method: "PATCH", body: { active: true }, cookie: admin });
    expect((await call("/api/login", { body: { username: "anna", password: "geheim-geheim-123" } })).status).toBe(200);
    expect((await call(`/calendar/${anna.icsToken}.ics`)).status).toBe(200);
  });

  it("keeps at least one active admin and never deactivates yourself", async () => {
    const chef = await seedUser("chef", { isAdmin: true });
    const boss = await seedUser("boss", { isAdmin: true });
    const admin = await login("chef");

    expect((await call(`/api/admin/users/${chef.id}`, { method: "PATCH", body: { active: false }, cookie: admin })).status).toBe(400);
    expect((await call(`/api/admin/users/${boss.id}`, { method: "PATCH", body: { active: false }, cookie: admin })).status).toBe(200);
    // boss is deactivated, so chef is the last active admin: no demoting, but deleting the former admin is fine.
    expect((await call(`/api/admin/users/${chef.id}`, { method: "PATCH", body: { isAdmin: false }, cookie: admin })).status).toBe(400);
    expect((await call(`/api/admin/users/${boss.id}`, { method: "DELETE", body: {}, cookie: admin })).status).toBe(200);
  });
});
