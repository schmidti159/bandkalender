// Worker configuration (read by the Vite plugin, cf and the Vitest integration). Deployment settings come from the
// environment: the deploy workflow sets APP_NAME and APP_URL from the GitHub variables of the same name.
import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };
import { D1_DATABASE_ID, D1_DATABASE_NAME, deployVar } from "./scripts/cloudflare.mjs";

/** Public address, e.g. "https://kalender.example.org". Empty: no custom domain, no redirect. */
const appUrl = deployVar("APP_URL", "");

export default defineConfig({
  worker: {
    name: "bandkalender",
    compatibilityDate: "2026-11-01",
    entrypoint,
    assets: {
      // Unknown paths fall back to index.html (the React app handles them).
      notFoundHandling: "single-page-application",
      // Every request except the hashed build files reaches the Worker first, so it can redirect other hostnames to
      // APP_URL; whatever the Worker doesn't handle itself it passes on to ASSETS.
      runWorkerFirst: ["/*", "!/assets/*"],
    },
    // cf deploy makes the Worker's custom domains match this list, so the domain of APP_URL is declared here. Without
    // APP_URL nothing is declared and existing domains stay as they are.
    ...(appUrl ? { domains: [new URL(appUrl).hostname] } : {}),
    // Keep the workers.dev address (cf turns it off by default once a domain is set): the Worker redirects it to
    // APP_URL, and calendar subscriptions made under it keep working.
    workersDev: true,
    env: {
      DB: bindings.d1({ id: D1_DATABASE_ID, name: D1_DATABASE_NAME }),
      ASSETS: bindings.assets(),
      // Shown in the header, login page, browser tab and calendar subscriptions.
      APP_NAME: bindings.text(deployVar("APP_NAME", "Bandkalender")),
      APP_URL: bindings.text(appUrl),
    },
    observability: { enabled: true },
  },
});
