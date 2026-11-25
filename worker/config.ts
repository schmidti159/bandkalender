import { DEFAULT_APP_NAME } from "./ics";

/** The app's display name from the APP_NAME variable (wrangler.jsonc, .dev.vars or the deploy workflow). */
export function appName(env: Env): string {
  return env.APP_NAME?.trim() || DEFAULT_APP_NAME;
}
