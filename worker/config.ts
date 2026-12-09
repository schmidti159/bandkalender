import { DEFAULT_APP_NAME } from "./ics";

/** The app's display name from the APP_NAME variable (wrangler.jsonc, .dev.vars or the deploy workflow). */
export function appName(env: Env): string {
  return env.APP_NAME?.trim() || DEFAULT_APP_NAME;
}

/** Origin of the app's public address from the APP_URL variable (e.g. "https://kalender.example.org"), or null if unset. */
export function publicOrigin(env: Env): string | null {
  const value = env.APP_URL?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
  } catch {
    // fall through
  }
  console.error(`APP_URL is not a valid http(s) URL: ${value}`);
  return null;
}

/** Origin for links the app hands out (calendar subscriptions): APP_URL if set, else the request's own origin. */
export function linkOrigin(env: Env, requestUrl: string): string {
  return publicOrigin(env) ?? new URL(requestUrl).origin;
}
