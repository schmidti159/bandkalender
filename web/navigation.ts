// Each page has its own address, so the browser's back/forward buttons move between pages and a page can be
// bookmarked or reloaded. The Worker serves the app for every path it doesn't handle itself (SPA fallback).
// Event links (/termin/<code>, see eventLink.ts) belong to the calendar.

export type View = "calendar" | "members" | "stats";

const VIEW_PATH: Record<View, string> = { calendar: "/", members: "/mitglieder", stats: "/statistik" };

/** The page for an address; everything unknown is the calendar. */
export function viewFromPath(pathname: string): View {
  const path = pathname.replace(/\/+$/, "") || "/";
  return (Object.keys(VIEW_PATH) as View[]).find((v) => VIEW_PATH[v] === path) ?? "calendar";
}

export function currentView(): View {
  return viewFromPath(window.location.pathname);
}

/** Opens a page as a new history entry (no entry if it is already shown). */
export function pushView(view: View) {
  if (window.location.pathname === VIEW_PATH[view]) return;
  history.pushState(null, "", VIEW_PATH[view]);
}

/** Shows a page's address without a new history entry (e.g. after logout or for a page the user may not see). */
export function replaceView(view: View) {
  if (window.location.pathname + window.location.search === VIEW_PATH[view]) return;
  history.replaceState(null, "", VIEW_PATH[view]);
}

/** Calls `onChange` with the page when the user goes back or forward. Returns the unsubscribe function. */
export function onViewChange(onChange: (view: View) => void): () => void {
  const listener = () => onChange(currentView());
  window.addEventListener("popstate", listener);
  return () => window.removeEventListener("popstate", listener);
}
