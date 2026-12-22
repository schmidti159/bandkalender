# Bandkalender

A small calendar for a band: members log in with username + password, see rehearsals and gigs in a calendar,
anyone can create events, and everyone answers each event with **Zusage / Vielleicht / Absage**.
Every member can subscribe to the calendar in Google/Apple/Outlook via a personal ICS link.
For gigs, admins record who was actually there, and a statistics page sums up attendance per member over any period.
The UI is German.

**Stack:** one Cloudflare Worker ([Hono](https://hono.dev)) serving a React + MUI + FullCalendar app,
with Cloudflare D1 (SQLite) as database. Runs on Cloudflare's free plan — no server, nothing to patch.

## Deploy (first time)

You need a free Cloudflare account and Node.js 26 (see [`.nvmrc`](.nvmrc)) with pnpm (`npm install -g pnpm`).

```bash
pnpm install
pnpm exec cf auth login                            # opens the browser, you log in yourself
pnpm exec cf d1 create --name bandkalender         # prints the new database's id
```

Put the printed `id` into `D1_DATABASE_ID` in [`scripts/cloudflare.mjs`](scripts/cloudflare.mjs), then:

```bash
pnpm db:migrate:remote        # create the tables
pnpm deploy:cf                # build + deploy → https://bandkalender.<your-subdomain>.workers.dev
pnpm create-admin --remote    # create your own admin account (asks for username + password)
```

Log in, open the user menu → **Mitglieder** and add the other band members. Each new member gets a start
password (shown once) that they must change on first login. For a custom domain (on a zone in your Cloudflare
account) set `APP_URL`, see below: the deployment attaches it to the Worker.

If you forked this repo, your own D1 database gets its own id: replace the one in `scripts/cloudflare.mjs`.
The Worker configuration is [`cloudflare.config.ts`](cloudflare.config.ts) (read by the Cloudflare Vite plugin, the
`cf` CLI and the tests).

## GitHub: CI, deployment and updates

| Workflow | When | What |
|---|---|---|
| [`ci.yml`](.github/workflows/ci.yml) | every push and pull request | typecheck, tests (Workers runtime + local D1), build, browser smoke test (Playwright) |
| [`deploy.yml`](.github/workflows/deploy.yml) | after CI passed for a push to `main`, or manually | D1 migrations, build, deploy to Cloudflare (a manual run also runs the checks) |
| [`backup.yml`](.github/workflows/backup.yml) | weekly (Monday night), or manually | encrypted database backup into a private repo, see [Backups](#backups) |
| [`dependabot.yml`](.github/dependabot.yml) | npm weekly (Monday), GitHub Actions monthly | PRs for updates: all minor/patch npm updates in one PR; major updates per package, or per package family (e.g. all `@mui/*`) where versions must move together |
| [`dependabot-automerge.yml`](.github/workflows/dependabot-automerge.yml) | after CI passed on a Dependabot PR | merges npm updates (major ones too) and starts the deployment; GitHub Actions updates and updates that fail CI wait for you |
| [`monitor.yml`](.github/workflows/monitor.yml) | hourly / weekly | uptime check of `/api/health` (repository variable `APP_URL` overrides the default URL); warns 30 days before the Cloudflare API token expires |

Set up once under **Settings → Environments → `production`** (create it; under *Deployment branches and tags* allow
only `main`). Environment secrets are only visible to the deploy job; repository secrets work too.

- Secret `CLOUDFLARE_API_TOKEN`: create it at Cloudflare → *My Profile → API Tokens* from the template
  **"Edit Cloudflare Workers"**, and add the permission **Account → D1 → Edit**.
- Secret `CLOUDFLARE_ACCOUNT_ID`: shown in the Cloudflare dashboard (Workers & Pages overview, right side).
- Variable `APP_NAME` (optional): the display name of your deployment, e.g. `Our Band Kalender`.
  Without it, the default `Bandkalender` from `cloudflare.config.ts` is used.
- Variable `APP_URL` (optional, as a *repository* variable so the monitor sees it too): the public address, e.g.
  `https://kalender.example.org`; its hostname must be on a zone in the same Cloudflare account. The deployment
  attaches it to the Worker as custom domain, the Worker redirects every other hostname (the `workers.dev` address)
  there, and calendar subscription links use it. The monitor checks this address. Without `APP_URL` the deployment
  leaves custom domains alone.

Merging a PR into `main` deploys it automatically once CI has passed on `main`. If CI fails, nothing is deployed.
npm updates from Dependabot, major ones included, are merged and deployed without you once CI (typecheck, tests,
build, browser smoke test) is green; only updates that fail CI and GitHub Actions updates need a look. Recommended: under **Settings → Rules** make the `check` job of CI a required status check for
`main` (with *Repository admin* on the bypass list, so admins can still push directly). Failed scheduled runs (backup, monitor) are emailed to you by GitHub.

## Updating manually

```bash
pnpm db:migrate:remote                        # only if there are new files in migrations/
APP_NAME="Our Band Kalender" APP_URL="https://kalender.example.org" pnpm deploy:cf
                                              # without them: default name, no redirect, domains untouched
```

## Local development

```bash
pnpm install
pnpm db:migrate:local
pnpm seed:local     # local test accounts "admin" and "test" (password: see scripts/seed-local.mjs)
pnpm dev            # http://localhost:5173 — app + API + local D1 (state in .cloudflare/state)
```

Another name locally: `APP_NAME="Our Band Kalender" pnpm dev`. Leave `APP_URL` unset locally, or localhost redirects
to that address.

Checks: `pnpm typecheck`, `pnpm test` (API + ICS tests in the Workers runtime), `pnpm build`, `pnpm test:e2e`
(browser smoke test against the built app with the local seed accounts; once: `pnpm exec playwright install chromium`).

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
  the `APP_NAME` variable (default `Bandkalender` in `cloudflare.config.ts`; set it as environment variable locally
  and per deployment with the GitHub variable `APP_NAME`, see below).
- **Public address:** with `APP_URL` set, requests to any other hostname (e.g. `bandkalender.<sub>.workers.dev`)
  are redirected permanently to the same path there (301; 308 for non-GET requests), so everyone ends up on one
  address with one login. Calendar feeds (`/calendar/…`) are exempt, so subscriptions made under the old address keep
  working. For this the Worker runs before the static files (except the hashed `/assets/*`) and hands everything it
  doesn't handle itself to the assets.
- **Accounts:** only admins create accounts (no self sign-up). New or reset passwords must be changed on the
  next login. Members who leave the band are best *deactivated* (Mitglieder → person icon) instead of deleted: they
  are logged out, can't log in, their calendar feed stops working and they no longer appear in answers or the
  attendance list, but their past attendance stays in the statistics. Reactivating restores the account; deleting
  removes the member together with their answers and attendance.
- **Gigs and attendance:** events have an *Auftritt* switch (existing events with the category "Auftritt" were
  switched on by migration 0004). From the gig's day on (so also on the evening
  itself), admins can record who was there in the event's details (*Anwesenheit erfassen*, the first time
  preselected with everyone who said yes while nobody is recorded). "Not recorded yet" and "nobody was there" are
  different states.
  *Statistik* (user menu, all members) shows, for a chosen period (default: this year), a table of members × gigs
  (green check: there, red cross: not there, "–": not recorded yet) with each member's attendances and their share
  of the gigs in the period: attendances / gigs with recorded attendance (gigs still missing their
  attendance don't lower anyone's share). Gigs count by their local start date (Europe/Berlin), cancelled
  gigs don't count, and gigs whose attendance is still missing are listed (linked for admins).
- **Events** use iCalendar (RFC 5545) fields: summary, description, location, URL, start/end, all-day,
  status (confirmed/tentative/cancelled), categories, sequence. Every member may edit and delete events.
- **Install as an app:** user menu → *Als App installieren* (shown when not already installed). Chrome, Edge and
  Android show their install prompt; for Safari (iPhone: Share → Add to Home Screen, Mac: File → Add to Dock) the
  menu shows the steps. The manifest is served by the Worker (`/manifest.webmanifest`, name from `APP_NAME`);
  icons are in [`public/icons/`](public/icons), generated from `favicon.svg` / `icon-maskable.svg` with
  `rsvg-convert`. There is no service worker, so the app needs a connection (as before). The installed app has no
  address bar, so direct links can only be shared from the browser.
- **Pages and back button:** the statistics (`/statistik`) and the members' page (`/mitglieder`) have their own
  addresses, so the browser's back/forward buttons switch between pages and a page survives a reload
  ([`web/navigation.ts`](web/navigation.ts)). The Worker serves the app for every path it doesn't handle itself.
- **Direct links:** while an event's details are open, the address bar shows its link (`/termin/<code>`), so it can
  be shared with the browser's own share/copy function. Opening the link (after logging in) shows the event. The
  code has 6 characters (lowercase letters and digits without look-alikes, about 890 million possibilities) and is
  stored per event with a unique index; it is not a secret, since the links only work for logged-in members. Older
  links of the form `/?termin=<id>` keep working.
- **ICS feed:** each member has a secret URL (user menu → *Kalender abonnieren*). It contains events from the
  last 90 days onward, each member's answer as `ATTENDEE;PARTSTAT=…`, and in the description your own answer and
  the event's direct link.
  The link can be regenerated, which invalidates the old one.

## Backups

[`backup.yml`](.github/workflows/backup.yml) exports the D1 database every Monday night, encrypts it with
[age](https://age-encryption.org) and commits it to a separate **private** GitHub repository. The dump is never
stored unencrypted: it contains every member's calendar link and the password hashes, and this repo is public.
The private key lives only with you (e.g. in your password manager), so the backups stay readable even if you lose
access to the Cloudflare account, and useless to anyone who gets hold of the backup repo.

**Set up once** (needs `age`: `brew install age`, or see age-encryption.org):

1. Create a private repository `<this repo>-backups` (e.g. `schmidti159/bandkalender-backups`), initialized with a
   README. Another name works too: set the variable `BACKUP_REPO` to `owner/name`.
2. Create the encryption key: `age-keygen -o bandkalender-backup-key.txt`. Put the file (or its content) into your
   password manager and delete it from disk. The line `# public key: age1…` is the public key.
3. In this repo under **Settings → Environments → `production`**, add the variable `BACKUP_AGE_RECIPIENT` with that
   public key `age1…`. Several keys (e.g. a second band member's) can be listed separated by spaces; each of them
   can decrypt.
4. Create an SSH key for pushing: `ssh-keygen -t ed25519 -N "" -C bandkalender-backup -f backup-deploy-key`.
   - In the **backup** repo under *Settings → Deploy keys → Add deploy key*: paste `backup-deploy-key.pub`, tick
     **Allow write access**.
   - In **this** repo under *Settings → Environments → `production`*: add the secret `BACKUP_DEPLOY_KEY` with the
     content of `backup-deploy-key` (the private key). Then delete both files.
5. Run it once by hand: *Actions → Backup → Run workflow*. A file `YYYY/bandkalender-<date>.sql.age` appears in
   the backup repo. If something is missing, the run fails and says what.

GitHub emails you when a scheduled run fails. In a public repo, GitHub pauses scheduled workflows after 60 days
without any commit; the workflow page then shows a button to re-enable it.

**Restore** (works with a brand-new Cloudflare account):

```bash
age -d -i bandkalender-backup-key.txt -o backup.sql 2026/bandkalender-<date>.sql.age
pnpm exec cf d1 create --name bandkalender         # new, empty database → put its id into scripts/cloudflare.mjs
pnpm exec wrangler d1 execute bandkalender --remote --file backup.sql   # (cf has no file import yet)
pnpm deploy:cf
```

Restore into an **empty** database and don't run the migrations first: the dump contains the tables and the list of
applied migrations. Logins and calendar links keep working; only the address changes if the domain changes.

## Operations

- **Free plan limits** (100,000 requests/day, 5 GB D1) are far beyond what a band needs.
- **CPU limit:** the free plan allows 10 ms CPU per request. A login (one PBKDF2 hash) takes roughly that.
  If logins fail with *"Worker exceeded resource limits"* (error 1102), switch to the Workers Paid plan
  ($5/month) or lower `PASSWORD_ITERATIONS` in `worker/crypto.ts` and `scripts/lib.mjs` (existing passwords
  are re-hashed automatically on the next login).
- **Backups:** see [Backups](#backups). D1 also keeps 30 days of point-in-time history ("Time Travel"), which
  only helps as long as you can log in to Cloudflare.
- **Logs:** Cloudflare dashboard → Workers & Pages → bandkalender → Observability.
- **Maintenance:** the deployed Worker keeps working without dependency updates; `compatibilityDate` in
  `cloudflare.config.ts` pins the runtime behaviour.
- **Tooling:** deploys, migrations and types use the `cf` CLI; `wrangler` is only still used for D1 export (backup)
  and import (restore), which `cf` doesn't offer yet.
