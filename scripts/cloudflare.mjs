// Deployment settings shared by cloudflare.config.ts and the scripts (types: cloudflare.d.mts).
// cf addresses D1 databases only by ID, so the ID lives here once: for the binding, migrations, create-admin, seed.
//
//   node scripts/cloudflare.mjs migrate --local|--remote   apply new files from migrations/
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** Created with `pnpm exec cf d1 create --name bandkalender` (region WEUR). Forks: put your own database's ID here. */
export const D1_DATABASE_ID = "55949532-8266-4e35-93b5-738196ea2aa4";
export const D1_DATABASE_NAME = "bandkalender";

/**
 * A deployment setting from the environment (the deploy workflow sets APP_NAME and APP_URL from GitHub variables),
 * or the fallback. Read here because cloudflare.config.ts is type-checked with the Worker, which has no `process`.
 */
export function deployVar(name, fallback) {
  return process.env[name]?.trim() || fallback;
}

/** Runs a `cf d1 …` command against the database, locally (Miniflare state in .cloudflare/state) or remotely. */
export function cfD1(args, { remote }) {
  const result = spawnSync("pnpm", ["exec", "cf", "d1", ...args, ...(remote ? [] : ["--local"])], { stdio: "inherit" });
  return result.status === 0;
}

// Only when run as a script; imported (config, other scripts, `node -e`) there may be no script path at all.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, target] = process.argv.slice(2);
  if (command !== "migrate" || !["--local", "--remote"].includes(target)) {
    console.error("Usage: node scripts/cloudflare.mjs migrate --local|--remote");
    process.exit(2);
  }
  process.exit(cfD1(["migrations", "apply", D1_DATABASE_ID], { remote: target === "--remote" }) ? 0 : 1);
}
