// Theme preference: "system" follows the OS; "light"/"dark" force it via <html data-theme>.
// The value lives in localStorage (per browser, nothing to send to the server).

export type Theme = "system" | "light" | "dark";
const KEY = "theme";
const EVENT = "locali-theme";

/**
 * Runs inline in <head> before first paint, so a dark-mode visitor never sees a white flash.
 * Keep it tiny and dependency-free: it is injected as a string.
 */
export const THEME_INIT_SCRIPT = `try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export function readTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system"; // storage blocked (private mode, strict settings)
  }
}

export function applyTheme(theme: Theme) {
  try {
    if (theme === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Still applied for this page view.
  }
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  window.dispatchEvent(new Event(EVENT));
}

/** For useSyncExternalStore: this tab's changes, and other tabs' via the storage event. */
export function subscribeTheme(onChange: () => void) {
  const fromOtherTab = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    const theme = readTheme();
    if (theme === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    onChange();
  };
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", fromOtherTab);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", fromOtherTab);
  };
}
