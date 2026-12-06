import type { Hono } from "hono";
import type { AppEnv } from "./auth";
import { appName } from "./config";

/** Same blue as the theme's primary color and the icons. */
const THEME_COLOR = "#3949ab";

/**
 * Web app manifest, so the calendar can be installed as an app (home screen, dock, start menu). Served by the
 * Worker instead of as a static file because the name comes from APP_NAME. Icons: public/icons/.
 */
export function registerManifestRoute(app: Hono<AppEnv>) {
  app.get("/manifest.webmanifest", (c) => {
    const name = appName(c.env);
    const manifest = {
      id: "/",
      name,
      short_name: name,
      lang: "de",
      start_url: "/",
      scope: "/",
      display: "standalone",
      theme_color: THEME_COLOR,
      background_color: THEME_COLOR,
      icons: [
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    };
    return c.body(JSON.stringify(manifest), 200, {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    });
  });
}
