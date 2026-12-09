import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "./auth";
import { publicOrigin } from "./config";

/**
 * Sends requests for any other hostname (e.g. the workers.dev address) permanently to APP_URL, keeping path and
 * query. Calendar feeds are exempt, so subscriptions made under the old address keep working.
 */
export const redirectToPublicUrl: MiddlewareHandler<AppEnv> = async (c, next) => {
  const origin = publicOrigin(c.env);
  const url = new URL(c.req.url);
  if (!origin || url.origin === origin || url.pathname.startsWith("/calendar/")) return next();
  // Concatenate instead of new URL(path, origin): a path like "//evil.example" would otherwise switch the host.
  const location = origin + url.pathname + url.search;
  // 301 for page loads; 308 keeps the method and body for anything else.
  return c.redirect(location, c.req.method === "GET" || c.req.method === "HEAD" ? 301 : 308);
};
