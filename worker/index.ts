import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { type AppEnv, requireAuth, requireJson } from "./auth";
import { appName } from "./config";
import { registerManifestRoute } from "./manifest";
import { registerAdminRoutes } from "./routes/admin";
import { registerAuthRoutes } from "./routes/auth";
import { registerCalendarRoutes } from "./routes/calendar";
import { registerEventRoutes } from "./routes/events";
import { registerMeRoutes } from "./routes/me";
import { registerStatsRoutes } from "./routes/stats";
import { redirectToPublicUrl } from "./redirect";
import { ValidationError } from "./validate";
import { bumpVersionOnChange, currentVersion } from "./version";

const api = new Hono<AppEnv>();
api.use(requireJson);
// Public endpoints are registered before requireAuth, so they work without a session.
api.get("/config", (c) => c.json({ appName: appName(c.env) }));
// For uptime monitoring: 200 only if the Worker runs and the database answers. Reveals nothing about the data.
api.get("/health", async (c) => {
  await c.env.DB.prepare("SELECT 1").first();
  return c.json({ ok: true }, 200, { "Cache-Control": "no-store" });
});
registerAuthRoutes(api);
api.use(requireAuth);
api.use(bumpVersionOnChange);
api.get("/version", async (c) => c.json({ version: await currentVersion(c.env.DB) }));
registerMeRoutes(api);
registerEventRoutes(api);
registerStatsRoutes(api);
registerAdminRoutes(api);
api.notFound((c) => c.json({ error: "Nicht gefunden." }, 404));

const app = new Hono<AppEnv>();
app.use(redirectToPublicUrl);
app.route("/api", api);
registerCalendarRoutes(app);
registerManifestRoute(app);
// Everything else is the React app (static assets, with index.html as fallback for unknown paths).
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

app.onError((err, c) => {
  if (err instanceof ValidationError) return c.json({ error: err.message }, 400);
  if (err instanceof SyntaxError) return c.json({ error: "Ungültiges JSON." }, 400);
  if (err instanceof HTTPException) return err.getResponse();
  console.error(err);
  return c.json({ error: "Interner Fehler." }, 500);
});

export default app;
