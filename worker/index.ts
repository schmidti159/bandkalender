import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { type AppEnv, requireAuth, requireJson } from "./auth";
import { appName } from "./config";
import { registerAdminRoutes } from "./routes/admin";
import { registerAuthRoutes } from "./routes/auth";
import { registerCalendarRoutes } from "./routes/calendar";
import { registerEventRoutes } from "./routes/events";
import { registerMeRoutes } from "./routes/me";
import { ValidationError } from "./validate";
import { bumpVersionOnChange, currentVersion } from "./version";

const api = new Hono<AppEnv>();
api.use(requireJson);
// Public endpoints are registered before requireAuth, so they work without a session.
api.get("/config", (c) => c.json({ appName: appName(c.env) }));
registerAuthRoutes(api);
api.use(requireAuth);
api.use(bumpVersionOnChange);
api.get("/version", async (c) => c.json({ version: await currentVersion(c.env.DB) }));
registerMeRoutes(api);
registerEventRoutes(api);
registerAdminRoutes(api);
api.notFound((c) => c.json({ error: "Nicht gefunden." }, 404));

const app = new Hono<AppEnv>();
app.route("/api", api);
registerCalendarRoutes(app);

app.onError((err, c) => {
  if (err instanceof ValidationError) return c.json({ error: err.message }, 400);
  if (err instanceof SyntaxError) return c.json({ error: "Ungültiges JSON." }, 400);
  if (err instanceof HTTPException) return err.getResponse();
  console.error(err);
  return c.json({ error: "Interner Fehler." }, 500);
});

export default app;
