import { defineConfig, devices } from "@playwright/test";

// Browser smoke test against the production build (Worker + assets in workerd, local D1), so that dependency
// updates that break the UI (not just the API) fail CI. Run with `pnpm test:e2e`.
const PORT = 4173;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "de-DE",
    timezoneId: "Europe/Berlin",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    // Local D1 with the schema and the seed accounts, then the built app.
    command: `pnpm db:migrate:local && pnpm seed:local && pnpm build && pnpm exec vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
