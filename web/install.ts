// "Als App installieren": Chrome, Edge and Android offer an install prompt (beforeinstallprompt) that the app can
// show from its own menu; Safari and Firefox have no such API, so for them the menu shows where the browser's own
// install command is. Imported once at startup so the event is caught even before the menu exists.

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // keep the browser's own mini-infobar from popping up; the menu offers it instead
    deferredPrompt = event as BeforeInstallPromptEvent;
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
  });
}

/** True when the app already runs as an installed app (own window, no browser UI). */
export function isInstalledApp(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Shows the browser's install prompt if it offers one. Returns false if there is none (Safari, Firefox, or the
 * browser decided not to offer it), so the caller can show instructions instead.
 */
export async function promptInstall(): Promise<boolean> {
  const prompt = deferredPrompt;
  if (!prompt) return false;
  deferredPrompt = null; // a prompt can be shown only once
  await prompt.prompt();
  await prompt.userChoice;
  return true;
}

export type InstallPlatform = "ios" | "android" | "mac-safari" | "firefox" | "other";

export function installPlatform(): InstallPlatform {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac; touch points tell them apart.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(ua)) return "android";
  if (/Firefox\//.test(ua)) return "firefox";
  if (/Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua)) return "mac-safari";
  return "other";
}
