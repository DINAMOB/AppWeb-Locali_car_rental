"use client";

import { useFormatter } from "next-intl";
import { useEffect, useSyncExternalStore } from "react";
import { BUTTON_PRIMARY_SMALL } from "@/components/ui";
import { Link, usePathname } from "@/i18n/navigation";
import { formatDateTimeRange } from "@/lib/date-format";
import { forgetDetails } from "@/lib/kept-details";
import { ONLINE_DRAFT_KEY, readOnlineDraft, type OnlineDraft } from "@/lib/online-draft";

// Online booking drafts (D56), kept in this browser only (src/lib/online-draft.ts).

/** Told to the banner of this tab (the "storage" event only reaches the other tabs). */
const CHANGED = "locali:booking-draft";

function store(action: (storage: Storage) => void) {
  try {
    action(localStorage);
  } catch {
    // Private mode or storage refused: no draft, nothing else changes.
  }
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

function readRaw(): string | null {
  try {
    return localStorage.getItem(ONLINE_DRAFT_KEY);
  } catch {
    return null;
  }
}

/** On the summary: remembers it as the booking to finish. Renders nothing. */
export function SaveOnlineDraft({ draft }: { draft: Omit<OnlineDraft, "savedAt"> }) {
  const { path, vehicle, start, end } = draft;
  useEffect(() => {
    const value: OnlineDraft = { path, vehicle, start, end, savedAt: new Date().toISOString() };
    store((s) => s.setItem(ONLINE_DRAFT_KEY, JSON.stringify(value)));
  }, [path, vehicle, start, end]);
  return null;
}

/** Once the booking is ordered: the draft has done its job. Renders nothing. */
export function ClearOnlineDraft() {
  useEffect(() => {
    store((s) => s.removeItem(ONLINE_DRAFT_KEY));
    forgetDetails();
  }, []);
  return null;
}

/** Pages where the banner would be in the way: the summary itself and the staff areas. */
const HIDDEN = /^\/(book|admin|developer)(\/|$)/;

/**
 * "Booking to finish": the car and the dates left on the summary, with "Resume" and a close
 * button that forgets the draft. Read in the browser only: the server never knows about it. A
 * stale draft is simply not shown (and replaced by the next summary visited).
 */
export function OnlineDraftBanner({
  labels,
}: {
  labels: { title: string; resume: string; dismiss: string };
}) {
  const pathname = usePathname();
  const format = useFormatter();
  // The stored text, read from this browser; the server and the first render see none.
  const raw = useSyncExternalStore(subscribe, readRaw, () => null);
  const draft = raw ? readOnlineDraft(raw, new Date()) : null;

  if (!draft || HIDDEN.test(pathname)) return null;
  return (
    <div className="wrap mt-3">
      <aside
        aria-label={labels.title}
        className="bg-surface rounded-card flex items-center gap-3 border px-3 py-2 sm:px-4"
      >
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-semibold">{labels.title}</p>
          <p className="truncate">
            {draft.vehicle} ·{" "}
            {formatDateTimeRange(format, new Date(draft.start), new Date(draft.end))}
          </p>
        </div>
        <Link href={draft.path} className={`${BUTTON_PRIMARY_SMALL} shrink-0`}>
          {labels.resume}
        </Link>
        <button
          type="button"
          onClick={() => store((s) => s.removeItem(ONLINE_DRAFT_KEY))}
          className="rounded-control hover:bg-background grid size-10 shrink-0 place-items-center text-lg"
        >
          <span aria-hidden="true">×</span>
          <span className="sr-only">{labels.dismiss}</span>
        </button>
      </aside>
    </div>
  );
}
