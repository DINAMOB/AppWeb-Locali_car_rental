"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { BUTTON_PRIMARY_SMALL } from "./ui";

/**
 * Pages where the notice never shows (owner request): the agency booking, whose own steps write
 * (a new customer, their driver details) and reload it anyway, and the customer signing on site.
 */
const QUIET_PAGES = [
  /^\/[a-z]{2}\/admin\/bookings\/new$/,
  /^\/[a-z]{2}\/admin\/bookings\/[^/]+\/contract\/on-site$/,
];

/** Read when checking, not with usePathname: that would need a Suspense boundary in every layout. */
const quietPage = () => QUIET_PAGES.some((page) => page.test(window.location.pathname));

/** Back office only (meeting of 2026-12-04): customers browsing the site are never interrupted. */
const ADMIN_PAGE = /^\/[a-z]{2}\/admin(\/|$)/;
const adminPage = () => ADMIN_PAGE.test(window.location.pathname);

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
  const [changed, setChanged] = useState(false);
  const seen = useRef<string | null>(null);
  /** Last version the server reported: "later" waits for a change after it. */
  const latest = useRef<string | null>(null);
  /** Page the version in `seen` was taken on. */
  const seenOn = useRef<string | null>(null);

  useEffect(() => {
    let busy = false;
    const check = async () => {
      if (busy || document.visibilityState !== "visible") return;
      // A public page polls nothing; the version is taken afresh on the next admin page.
      if (!adminPage()) {
        seenOn.current = null;
        setChanged(false);
        return;
      }
      busy = true;
      try {
        const response = await fetch("/api/live", { cache: "no-store" });
        if (!response.ok) return;
        const live = (await response.json()) as { v: string };
        latest.current = live.v;
        // Another page since the last check (a link, or the redirect after the person's own
        // booking): it was rendered with the latest data, so it starts from this version and
        // nobody is told that their own action "changed the page".
        const page = window.location.pathname;
        if (seenOn.current !== page) {
          seenOn.current = page;
          seen.current = live.v;
          setChanged(false);
        } else if (quietPage()) setChanged(false);
        else if (seen.current !== null && live.v !== seen.current) setChanged(true);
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
      {changed && (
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
