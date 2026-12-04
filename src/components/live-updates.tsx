"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { BUTTON_PRIMARY_SMALL } from "./ui";

/**
 * Pages where the notice never shows (owner request): the agency booking, whose own steps write
 * (a new customer, their driver details) and reload it anyway, and the customer signing on site.
 */
const QUIET_PAGES = [/^\/admin\/bookings\/new$/, /^\/admin\/bookings\/[^/]+\/contract\/on-site$/];

/** How often an open, visible page asks whether something changed. */
const POLL_MS = 10_000;

/**
 * Tells the person when data changed on the server (src/app/api/live/route.ts). Never refreshes
 * on its own, which could cut what someone is typing or move a button under their finger: a
 * small notice offers it, and they choose when. Hidden tabs do not ask.
 *
 * A new version of the site needs no notice: the next link followed loads it in full (Next
 * compares build ids), and forms opened before the deployment still send, their Server Action
 * ids being kept by NEXT_SERVER_ACTIONS_ENCRYPTION_KEY (Dockerfile).
 */
export function LiveUpdates() {
  const t = useTranslations("Live");
  const router = useRouter();
  const pathname = usePathname();
  const quiet = QUIET_PAGES.some((page) => page.test(pathname));
  const [changed, setChanged] = useState(false);
  const seen = useRef<string | null>(null);
  /** Last version the server reported: "later" waits for a change after it. */
  const latest = useRef<string | null>(null);

  useEffect(() => {
    let busy = false;
    const check = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const response = await fetch("/api/live", { cache: "no-store" });
        if (!response.ok) return;
        const live = (await response.json()) as { v: string };
        latest.current = live.v;
        if (seen.current !== null && live.v !== seen.current) setChanged(true);
        seen.current ??= live.v;
      } catch {
        // Offline or server restarting: the next check tries again.
      } finally {
        busy = false;
      }
    };
    void check();
    const timer = window.setInterval(check, POLL_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  // The live region is always there, only its content changes: screen readers announce it.
  return (
    <div role="status">
      {changed && !quiet && (
        <div className="bg-inverse text-inverse-foreground rounded-card shadow-raised fixed inset-x-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 flex flex-wrap items-center gap-3 p-3 text-sm sm:right-6 sm:left-auto sm:max-w-md md:bottom-6 print:hidden">
          <p className="min-w-0 flex-1">{t("changed")}</p>
          <button
            type="button"
            onClick={() => {
              // Picks up the new server data in place: what was typed in forms stays.
              seen.current = null;
              setChanged(false);
              router.refresh();
            }}
            className={BUTTON_PRIMARY_SMALL}
          >
            {t("refresh")}
          </button>
          <button
            type="button"
            onClick={() => {
              seen.current = latest.current;
              setChanged(false);
            }}
            className="text-inverse-muted hover:text-inverse-foreground min-h-10 px-2 underline"
          >
            {t("later")}
          </button>
        </div>
      )}
    </div>
  );
}
