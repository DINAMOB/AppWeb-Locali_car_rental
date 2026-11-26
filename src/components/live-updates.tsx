"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { BUTTON_PRIMARY_SMALL } from "./ui";

/** How often an open, visible page asks whether something changed. */
const POLL_MS = 10_000;

type Notice = "changed" | "newVersion" | null;

/**
 * Tells the person when the page is out of date (src/app/api/live/route.ts): data changed on
 * the server, or a new version of the site was deployed. Never refreshes or reloads on its own,
 * which could cut what someone is typing or move a button under their finger: a small notice
 * offers it, and they choose when. Hidden tabs do not ask.
 */
export function LiveUpdates() {
  const t = useTranslations("Live");
  const router = useRouter();
  const [notice, setNotice] = useState<Notice>(null);
  const seen = useRef<{ version: string | null; build: string | null }>({
    version: null,
    build: null,
  });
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
        const live = (await response.json()) as { v: string; build: string | null };
        latest.current = live.v;
        const { version, build } = seen.current;
        if (build && live.build && live.build !== build) setNotice("newVersion");
        else if (version !== null && live.v !== version) {
          setNotice((n) => (n === "newVersion" ? n : "changed"));
        }
        seen.current = { version: version ?? live.v, build: build ?? live.build };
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
      {notice && (
        <div className="bg-inverse text-inverse-foreground rounded-card shadow-raised fixed inset-x-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 flex flex-wrap items-center gap-3 p-3 text-sm sm:right-6 sm:left-auto sm:max-w-md md:bottom-6 print:hidden">
          <p className="min-w-0 flex-1">{t(notice)}</p>
          <button
            type="button"
            onClick={() => {
              if (notice === "newVersion") {
                window.location.reload();
                return;
              }
              // Picks up the new server data in place: what was typed in forms stays.
              seen.current.version = null;
              setNotice(null);
              router.refresh();
            }}
            className={BUTTON_PRIMARY_SMALL}
          >
            {t(notice === "newVersion" ? "reload" : "refresh")}
          </button>
          <button
            type="button"
            onClick={() => {
              seen.current.version = latest.current;
              setNotice(null);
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
