# Bandkalender

A small calendar for a band: members log in with username + password, see rehearsals and gigs in a calendar,
anyone can create events, and everyone answers each event with **Zusage / Vielleicht / Absage**.
Every member can subscribe to the calendar in Google/Apple/Outlook via a personal ICS link.
The UI is German.

**Stack:** one Cloudflare Worker ([Hono](https://hono.dev)) serving a React + MUI + FullCalendar app,
with Cloudflare D1 (SQLite) as database. Runs on Cloudflare's free plan — no server, nothing to patch.

## Deploy (first time)

You need a free Cloudflare account and Node.js ≥ 22 with pnpm (`npm install -g pnpm`).

```bash
pnpm install
pnpm exec wrangler login                      # opens the browser, you log in yourself
pnpm exec wrangler d1 create bandkalender     # prints a database_id
```

Paste the printed `database_id` into [`wrangler.jsonc`](wrangler.jsonc), then:

```bash
pnpm db:migrate:remote        # create the tables
pnpm deploy:cf                # build + deploy → https://bandkalender.<your-subdomain>.workers.dev
pnpm create-admin --remote    # create your own admin account (asks for username + password)
```

Log in, open the user menu → **Mitglieder** and add the other band members. Each new member gets a start
password (shown once) that they must change on first login. A custom domain can be attached later in the
Cloudflare dashboard (Workers & Pages → bandkalender → Settings → Domains & Routes).

## Updating

```bash
pnpm db:migrate:remote   # only if there are new files in migrations/
pnpm deploy:cf
```

## Local development

```bash
pnpm install
pnpm db:migrate:local
cp .dev.vars.example .dev.vars   # optional: local settings such as APP_NAME
pnpm seed:local     # local test accounts "admin" and "test" (password: see scripts/seed-local.mjs)
pnpm dev            # http://localhost:5173 — app + API + local D1
```

Checks: `pnpm typecheck`, `pnpm test` (API + ICS tests in the Workers runtime), `pnpm build`.

## How it works

| Path | What |
|---|---|
| [`worker/`](worker) | API (`/api/*`), auth, ICS feed (`/calendar/<token>.ics`) |
| [`web/`](web) | React frontend |
| [`shared/types.ts`](shared/types.ts) | Types shared by API and frontend |
| [`migrations/`](migrations) | D1 schema |
| [`scripts/`](scripts) | `create-admin` and `seed-local` |
| [`test/`](test) | Vitest tests running inside the Workers runtime |

- **Logins:** passwords are hashed with PBKDF2-SHA256 (100,000 iterations, built into Workers — no
  dependency). Sessions are random tokens in an `HttpOnly; Secure; SameSite=Lax` cookie; the database only
  stores their SHA-256. After 10 failed logins within 15 minutes, logins for that username/IP are paused for
  15 minutes. State-changing requests must be JSON (CSRF protection).
- **App name:** the name shown in the header, login page, browser tab and calendar subscriptions comes from
  the `APP_NAME` variable (default `Bandkalender` in `wrangler.jsonc`; override locally in `.dev.vars` and per
  deployment with the GitHub variable `APP_NAME`, see below).
- **Accounts:** only admins create accounts (no self sign-up). New or reset passwords must be changed on the
  next login.
- **Events** use iCalendar (RFC 5545) fields: summary, description, location, URL, start/end, all-day,
  status (confirmed/tentative/cancelled), categories, sequence. Every member may edit and delete events.
- **ICS feed:** each member has a secret URL (user menu → *Kalender abonnieren*). It contains events from the
  last 90 days onward, each member's answer as `ATTENDEE;PARTSTAT=…`, and your own answer in the description.
  The link can be regenerated, which invalidates the old one.

## Operations

- **Free plan limits** (100,000 requests/day, 5 GB D1) are far beyond what a band needs.
- **CPU limit:** the free plan allows 10 ms CPU per request. A login (one PBKDF2 hash) takes roughly that.
  If logins fail with *"Worker exceeded resource limits"* (error 1102), switch to the Workers Paid plan
  ($5/month) or lower `PASSWORD_ITERATIONS` in `worker/crypto.ts` and `scripts/lib.mjs` (existing passwords
  are re-hashed automatically on the next login).
- **Backups:** `pnpm exec wrangler d1 export bandkalender --remote --output backup.sql`. D1 also keeps 30 days
  of point-in-time history ("Time Travel").
- **Logs:** Cloudflare dashboard → Workers & Pages → bandkalender → Observability.
- **Maintenance:** the deployed Worker keeps working without dependency updates; `compatibility_date` in
  `wrangler.jsonc` pins the runtime behaviour.
