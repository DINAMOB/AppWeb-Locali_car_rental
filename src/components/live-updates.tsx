"use client";

import { useEffect } from "react";
import { useRouter } from "@/i18n/navigation";

/** How often an open, visible page asks whether something changed. */
const POLL_MS = 5_000;

/** Typing in a field: a refresh now could move the page under the person's fingers. */
function isEditing() {
  const el = document.activeElement;
  return el instanceof HTMLElement && el.matches("input, textarea, select, [contenteditable]");
}

/**
 * Keeps the open page up to date (src/app/api/live/route.ts). A write on the server (a booking,
 * a confirmation, a vehicle edited…) refreshes the page's server data in place, without
 * reloading it, so forms keep what was typed; a new deployment reloads the page. Both wait
 * until the person is not typing. Hidden tabs do not ask; they catch up when shown again.
 */
export function LiveUpdates() {
  const router = useRouter();
  useEffect(() => {
    let version: string | null = null;
    let build: string | null = null;
    let busy = false;

    const check = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const response = await fetch("/api/live", { cache: "no-store" });
        if (!response.ok) return;
        const live = (await response.json()) as { v: string; build: string | null };
        if (build && live.build && live.build !== build) {
          if (!isEditing()) window.location.reload();
          return;
        }
        build ??= live.build;
        if (version === null) version = live.v;
        else if (live.v !== version && !isEditing()) {
          version = live.v;
          router.refresh();
        }
      } catch {
        // Offline or server restarting: the next check tries again.
      } finally {
        busy = false;
      }
    };

    void check();
    const timer = window.setInterval(check, POLL_MS);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [router]);
  return null;
}
