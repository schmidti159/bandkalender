import ICAL from "ical.js";
import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import type { AdminUser, CalendarEvent, Me } from "../shared/types";
import { MAX_LOGIN_FAILURES } from "../worker/auth";
import { ORIGIN, PASSWORD, call, login, resetDb, seedUser, timedEvent } from "./helpers";

beforeEach(resetDb);

describe("config", () => {
  it("serves the app name without a session", async () => {
    const res = await call("/api/config");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ appName: "Bandkalender" });
  });
});

describe("health", () => {
  it("answers without a session once the database responds", async () => {
    const res = await call("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

describe("manifest", () => {
  it("serves the web app manifest with the app name and installable icons, without a session", async () => {
    const res = await call("/manifest.webmanifest");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/manifest+json");
    const manifest = (await res.json()) as { name: string; display: string; start_url: string; icons: { sizes: string; purpose: string }[] };
    expect(manifest.name).toBe("Bandkalender");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/");
    expect(manifest.icons.map((i) => `${i.sizes} ${i.purpose}`)).toEqual(["192x192 any", "512x512 any", "512x512 maskable"]);
  });
});

describe("redirect to APP_URL", () => {
  const OTHER = "https://bandkalender.someone.workers.dev";
  const fetchAt = (url: string, init?: RequestInit) =>
    (exports as unknown as { default: Fetcher }).default.fetch(new Request(url, { redirect: "manual", ...init }));

  it("sends page loads on another hostname to the same path at APP_URL", async () => {
    const res = await fetchAt(`${OTHER}/termin/abc123?x=1`);
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe(`${ORIGIN}/termin/abc123?x=1`);
  });

  it("keeps the method for API calls", async () => {
    const res = await fetchAt(`${OTHER}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe(`${ORIGIN}/api/login`);
  });

  it("never redirects to a host taken from the path", async () => {
    const res = await fetchAt(`${OTHER}//evil.example/x`);
    expect(res.headers.get("location")).toBe(`${ORIGIN}//evil.example/x`);
  });

  it("leaves the canonical host and calendar feeds under the old address alone", async () => {
    expect((await call("/api/health")).status).toBe(200);
    const anna = await seedUser("anna");
    const res = await fetchAt(`${OTHER}/calendar/${anna.icsToken}.ics`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("BEGIN:VCALENDAR");
  });
});

describe("auth", () => {
  it("rejects API calls without a session", async () => {
    expect((await call("/api/me")).status).toBe(401);
    expect((await call("/api/events")).status).toBe(401);
    expect((await call("/api/admin/users")).status).toBe(401);
  });

  it("logs in with the right password (case-insensitive username) and out again", async () => {
    await seedUser("anna");
    const cookie = await login("ANNA");
    const me = (await (await call("/api/me", { cookie })).json()) as Me;
    expect(me.username).toBe("anna");

    expect((await call("/api/logout", { body: {}, cookie })).status).toBe(200);
    expect((await call("/api/me", { cookie })).status).toBe(401);
  });

  it("sets a secure, http-only session cookie", async () => {
    await seedUser("anna");
    const res = await call("/api/login", { body: { username: "anna", password: PASSWORD } });
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it("rejects wrong passwords and unknown users with the same message", async () => {
    await seedUser("anna");
    const wrong = await call("/api/login", { body: { username: "anna", password: "falsch-falsch" } });
    const unknown = await call("/api/login", { body: { username: "nobody", password: "falsch-falsch" } });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await wrong.json()).toEqual(await unknown.json());
  });

  it("locks the login after too many failures, even for the right password", async () => {
    await seedUser("anna");
    for (let i = 0; i < MAX_LOGIN_FAILURES; i++) {
      await call("/api/login", { body: { username: "anna", password: "falsch-falsch" } });
    }
    const res = await call("/api/login", { body: { username: "anna", password: PASSWORD } });
    expect(res.status).toBe(429);
  });

  it("rejects state-changing requests that are not JSON (CSRF)", async () => {
    await seedUser("anna");
    const cookie = await login("anna");
    const res = await call("/api/events", {
      body: "summary=x",
      cookie,
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    expect(res.status).toBe(415);
  });

  it("forces a password change and only allows the change endpoints until then", async () => {
    await seedUser("bert", { mustChangePassword: true });
    const cookie = await login("bert");
    expect((await call("/api/events", { cookie })).status).toBe(403);
    const me = (await (await call("/api/me", { cookie })).json()) as Me;
    expect(me.mustChangePassword).toBe(true);

    const tooShort = await call("/api/me/password", { body: { currentPassword: PASSWORD, newPassword: "kurz" }, cookie });
    expect(tooShort.status).toBe(400);

    const ok = await call("/api/me/password", {
      body: { currentPassword: PASSWORD, newPassword: "ein-neues-passwort" },
      cookie,
    });
    expect(ok.status).toBe(200);
    expect((await call("/api/events", { cookie })).status).toBe(200);
    await login("bert", "ein-neues-passwort");
  });
});

describe("events and RSVPs", () => {
  it("creates, updates (sequence +1) and deletes events", async () => {
    await seedUser("anna");
    const cookie = await login("anna");

    const created = await call("/api/events", { body: timedEvent, cookie });
    expect(created.status).toBe(201);
    const event = (await created.json()) as CalendarEvent;
    expect(event).toMatchObject({ summary: "Bandprobe", status: "CONFIRMED", sequence: 0, allDay: false });

    const updated = await call(`/api/events/${event.id}`, {
      method: "PUT",
      body: { ...timedEvent, summary: "Generalprobe", status: "TENTATIVE" },
      cookie,
    });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({ summary: "Generalprobe", status: "TENTATIVE", sequence: 1 });

    expect((await call(`/api/events/${event.id}`, { method: "DELETE", body: {}, cookie })).status).toBe(200);
    expect((await call(`/api/events/${event.id}`, { cookie })).status).toBe(404);
  });

  it("stores all-day events as dates with an exclusive end", async () => {
    await seedUser("anna");
    const cookie = await login("anna");
    const res = await call("/api/events", {
      body: { summary: "Festival", allDay: true, start: "2026-12-05", end: "2026-12-07" },
      cookie,
    });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ allDay: true, start: "2026-12-05", end: "2026-12-07" });
  });

  it("rejects invalid events", async () => {
    await seedUser("anna");
    const cookie = await login("anna");
    const bad = [
      { ...timedEvent, summary: "" },
      { ...timedEvent, end: "2026-12-01T17:00:00.000Z" },
      { ...timedEvent, start: "kein-datum" },
      { ...timedEvent, url: "javascript:alert(1)" },
      { ...timedEvent, status: "MAYBE" },
      { summary: "x", allDay: true, start: "2026-12-05", end: "2026-12-05" },
    ];
    for (const body of bad) {
      expect((await call("/api/events", { body, cookie })).status, JSON.stringify(body)).toBe(400);
    }
  });

  it("writes only the caller's own RSVP", async () => {
    const anna = await seedUser("anna");
    const bert = await seedUser("bert");
    const annaCookie = await login("anna");
    const bertCookie = await login("bert");
    const event = (await (await call("/api/events", { body: timedEvent, cookie: annaCookie })).json()) as CalendarEvent;

    await call(`/api/events/${event.id}/rsvp`, { method: "PUT", body: { status: "yes" }, cookie: annaCookie });
    // Bert tries to answer "for Anna" — the userId field is ignored.
    const res = await call(`/api/events/${event.id}/rsvp`, {
      method: "PUT",
      body: { status: "no", userId: anna.id, comment: "Bin krank" },
      cookie: bertCookie,
    });
    const after = (await res.json()) as CalendarEvent;
    const byUser = Object.fromEntries(after.rsvps.map((r) => [r.userId, r]));
    expect(byUser[anna.id]?.status).toBe("yes");
    expect(byUser[bert.id]).toMatchObject({ status: "no", comment: "Bin krank" });

    const invalid = await call(`/api/events/${event.id}/rsvp`, { method: "PUT", body: { status: "ja" }, cookie: bertCookie });
    expect(invalid.status).toBe(400);
  });
});

describe("duplicate", () => {
  it("copies an event to several days without RSVPs, all or nothing", async () => {
    await seedUser("anna");
    const cookie = await login("anna");
    const source = (await (
      await call("/api/events", {
        body: { ...timedEvent, description: "Neue Songs", status: "TENTATIVE", categories: ["Probe"] },
        cookie,
      })
    ).json()) as CalendarEvent;
    await call(`/api/events/${source.id}/rsvp`, { method: "PUT", body: { status: "yes" }, cookie });

    const res = await call(`/api/events/${source.id}/duplicate`, {
      body: {
        occurrences: [
          { start: "2026-12-08T18:00:00.000Z", end: "2026-12-08T21:00:00.000Z" },
          { start: "2026-12-15T18:00:00.000Z", end: "2026-12-15T21:00:00.000Z" },
        ],
      },
      cookie,
    });
    expect(res.status).toBe(201);
    const { ids } = (await res.json()) as { ids: string[] };
    expect(ids).toHaveLength(2);

    const copy = (await (await call(`/api/events/${ids[0]}`, { cookie })).json()) as CalendarEvent;
    expect(copy).toMatchObject({
      summary: "Bandprobe",
      description: "Neue Songs",
      location: "Proberaum",
      status: "TENTATIVE",
      categories: ["Probe"],
      start: "2026-12-08T18:00:00.000Z",
      end: "2026-12-08T21:00:00.000Z",
      sequence: 0,
      rsvps: [],
    });
    // Every event gets its own short code for direct links.
    const events = (await (await call("/api/events", { cookie })).json()) as CalendarEvent[];
    const codes = events.map((e) => e.code);
    expect(codes).toHaveLength(3);
    expect(new Set(codes).size).toBe(3);
    for (const code of codes) expect(code).toMatch(/^[2-9a-hjkmnp-z]{6}$/);

    // One invalid occurrence → nothing is created.
    const before = ((await (await call("/api/events", { cookie })).json()) as CalendarEvent[]).length;
    const bad = await call(`/api/events/${source.id}/duplicate`, {
      body: {
        occurrences: [
          { start: "2026-12-22T18:00:00.000Z", end: "2026-12-22T21:00:00.000Z" },
          { start: "kein-datum", end: "2026-12-29T21:00:00.000Z" },
        ],
      },
      cookie,
    });
    expect(bad.status).toBe(400);
    const after = ((await (await call("/api/events", { cookie })).json()) as CalendarEvent[]).length;
    expect(after).toBe(before);
  });

  it("validates the request", async () => {
    await seedUser("anna");
    const cookie = await login("anna");
    const allDay = (await (
      await call("/api/events", { body: { summary: "Festival", allDay: true, start: "2026-12-05", end: "2026-12-07" }, cookie })
    ).json()) as CalendarEvent;
    expect((await call(`/api/events/${allDay.id}/duplicate`, { body: { occurrences: [] }, cookie })).status).toBe(400);
    // All-day copies need dates, not timestamps.
    const wrongFormat = await call(`/api/events/${allDay.id}/duplicate`, {
      body: { occurrences: [{ start: "2026-12-12T00:00:00.000Z", end: "2026-12-14T00:00:00.000Z" }] },
      cookie,
    });
    expect(wrongFormat.status).toBe(400);
    const ok = await call(`/api/events/${allDay.id}/duplicate`, {
      body: { occurrences: [{ start: "2026-12-12", end: "2026-12-14" }] },
      cookie,
    });
    expect(ok.status).toBe(201);
    expect((await call("/api/events/does-not-exist/duplicate", { body: { occurrences: [] }, cookie })).status).toBe(404);
  });
});

describe("live updates", () => {
  it("bumps the version on successful changes only", async () => {
    await seedUser("anna");
    const cookie = await login("anna");
    const version = async () => ((await (await call("/api/version", { cookie })).json()) as { version: number }).version;

    const v0 = await version();
    await call("/api/events", { cookie }); // read → no change
    expect(await version()).toBe(v0);

    const event = (await (await call("/api/events", { body: timedEvent, cookie })).json()) as CalendarEvent;
    const v1 = await version();
    expect(v1).toBeGreaterThan(v0);

    await call(`/api/events/${event.id}/rsvp`, { method: "PUT", body: { status: "yes" }, cookie });
    const v2 = await version();
    expect(v2).toBeGreaterThan(v1);

    // Invalid request → no change.
    expect((await call("/api/events", { body: { summary: "" }, cookie })).status).toBe(400);
    expect(await version()).toBe(v2);
  });

  it("requires a session", async () => {
    expect((await call("/api/version")).status).toBe(401);
  });
});

describe("admin", () => {
  it("is forbidden for non-admins", async () => {
    await seedUser("anna");
    const cookie = await login("anna");
    expect((await call("/api/admin/users", { cookie })).status).toBe(403);
  });

  it("creates members who must change their password, and protects the last admin", async () => {
    const admin = await seedUser("chef", { isAdmin: true });
    const cookie = await login("chef");

    const created = await call("/api/admin/users", {
      body: { username: "dora", displayName: "Dora (Drums)", password: "start-passwort-1" },
      cookie,
    });
    expect(created.status).toBe(201);
    const dora = (await created.json()) as AdminUser;
    expect(dora).toMatchObject({ username: "dora", displayName: "Dora (Drums)", isAdmin: false, mustChangePassword: true });

    const dup = await call("/api/admin/users", { body: { username: "DORA", password: "start-passwort-1" }, cookie });
    expect(dup.status).toBe(409);

    // Cannot demote or delete yourself (you are the last admin).
    expect((await call(`/api/admin/users/${admin.id}`, { method: "PATCH", body: { isAdmin: false }, cookie })).status).toBe(400);
    expect((await call(`/api/admin/users/${admin.id}`, { method: "DELETE", body: {}, cookie })).status).toBe(400);

    // Reset password logs the member out and forces a change.
    const doraCookie = await login("dora", "start-passwort-1");
    const reset = await call(`/api/admin/users/${dora.id}/password`, { body: { password: "anderes-passwort" }, cookie });
    expect(reset.status).toBe(200);
    expect((await call("/api/me", { cookie: doraCookie })).status).toBe(401);

    expect((await call(`/api/admin/users/${dora.id}`, { method: "DELETE", body: {}, cookie })).status).toBe(200);
    const users = (await (await call("/api/admin/users", { cookie })).json()) as AdminUser[];
    expect(users.map((u) => u.username)).toEqual(["chef"]);
  });
});

describe("ICS feed", () => {
  it("serves a valid calendar for a valid token and 404 otherwise", async () => {
    const anna = await seedUser("anna");
    await seedUser("bert");
    const cookie = await login("anna");
    const event = (await (await call("/api/events", { body: timedEvent, cookie })).json()) as CalendarEvent;
    await call(`/api/events/${event.id}/rsvp`, { method: "PUT", body: { status: "maybe" }, cookie });

    const res = await call(`/calendar/${anna.icsToken}.ics`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/calendar");
    const text = await res.text();
    const comp = new ICAL.Component(ICAL.parse(text));
    const vevent = comp.getFirstSubcomponent("vevent")!;
    expect(vevent.getFirstPropertyValue("summary")).toBe("Bandprobe");
    expect(String(vevent.getFirstPropertyValue("description"))).toContain("Deine Antwort: Vielleicht");
    expect(event.code).toMatch(/^[2-9a-hjkmnp-z]{6}$/);
    expect(String(vevent.getFirstPropertyValue("description"))).toContain(`/termin/${event.code}`);
    const partstats = vevent.getAllProperties("attendee").map((p) => p.getParameter("partstat"));
    expect(partstats.sort()).toEqual(["NEEDS-ACTION", "TENTATIVE"]);

    expect((await call("/calendar/not-a-valid-token-at-all.ics")).status).toBe(404);
  });

  it("invalidates the old URL when the link is regenerated", async () => {
    const anna = await seedUser("anna");
    const cookie = await login("anna");
    const { url } = (await (await call("/api/me/ics/regenerate", { body: {}, cookie })).json()) as { url: string };
    expect(url).toMatch(/\/calendar\/[A-Za-z0-9_-]+\.ics$/);
    expect((await call(`/calendar/${anna.icsToken}.ics`)).status).toBe(404);
    expect((await call(new URL(url).pathname)).status).toBe(200);
  });

  it("stores only hashed session tokens", async () => {
    await seedUser("anna");
    const cookie = await login("anna");
    const token = cookie.slice("sid=".length);
    const row = await env.DB.prepare("SELECT token_hash FROM sessions").first<{ token_hash: string }>();
    expect(row?.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.token_hash).not.toBe(token);
  });
});
