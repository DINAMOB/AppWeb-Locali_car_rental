"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, SECTION_TITLE } from "@/components/ui";
import { usePathname, useRouter } from "@/i18n/navigation";
import { isPickStep, onStepPage, stepHref, TOURS, type TourStep } from "@/lib/admin-tours";

// The guided tour on the real back office screens (decision D30): a bubble that points at a part
// of the page and says what to do. It reads and moves nothing on the page; staff act themselves.
// The tour in progress is kept in sessionStorage so it follows the staff member from page to page.

const STORAGE_KEY = "locali.tour";
/** Fired by StartTourButton: storage events do not reach the tab that wrote. */
export const TOUR_EVENT = "locali-tour";

/** `nav`: the tour is opening the step's page, so being elsewhere for a moment is expected. */
export type TourState = { tour: string; steps: number[]; at: number; nav?: boolean };

export function readTour(): TourState | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as TourState) : null;
  } catch {
    return null;
  }
}

export function writeTour(state: TourState | null) {
  try {
    if (state) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private window or blocked storage: the tour lasts as long as this page.
  }
  window.dispatchEvent(new Event(TOUR_EVENT));
}

/** Where to pick a record for a step on "any booking" or "any vehicle". */
const pickList = (step: TourStep) =>
  step.path.startsWith("/admin/vehicles") ? "/admin/vehicles" : "/admin/bookings";

/** How long a target may take to appear (pages stream in). */
const FIND_FOR_MS = 4000;

export function TourGuide() {
  const t = useTranslations("Tutorial");
  const pathname = usePathname();
  const tab = useSearchParams().get("tab");
  const router = useRouter();
  const uid = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [state, setState] = useState<TourState | null>(null);
  // What the current step points at, tagged with the step: a new step starts from nothing.
  const [found, setFound] = useState<{ key: string; rect: DOMRect | null; missing: boolean }>({
    key: "",
    rect: null,
    missing: false,
  });

  useEffect(() => {
    const sync = () => setState(readTour());
    sync();
    window.addEventListener(TOUR_EVENT, sync);
    return () => window.removeEventListener(TOUR_EVENT, sync);
  }, []);

  const tour = state ? TOURS.find((x) => x.id === state.tour) : undefined;
  const step = tour && state ? tour.steps[state.steps[state.at]] : undefined;
  const here = step ? onStepPage(step, pathname, tab) : false;
  const stepKey = state && step && here ? `${state.tour}:${state.at}:${pathname}` : "";
  const rect = found.key === stepKey ? found.rect : null;
  const missing = found.key === stepKey && found.missing;

  // Find what the step points at, then keep the highlight on it while the page scrolls.
  useEffect(() => {
    if (!stepKey || !step?.target) return;
    const targets = Array.isArray(step.target) ? step.target : [step.target];
    let element: Element | null = null;
    let frame = 0;
    const follow = () => {
      if (element)
        setFound({ key: stepKey, rect: element.getBoundingClientRect(), missing: false });
    };
    const started = Date.now();
    const find = () => {
      // Hidden (another step, a closed fold) counts as not there: the next target is tried.
      element =
        targets.map((t) => document.querySelector(t)).find((e) => e?.getClientRects().length) ??
        null;
      if (element) {
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        element.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
        follow();
        return;
      }
      if (Date.now() - started < FIND_FOR_MS) frame = window.setTimeout(find, 150);
      else setFound({ key: stepKey, rect: null, missing: true });
    };
    // Next frame: the page of a new step may still be painting.
    frame = window.setTimeout(find, 0);
    const onMove = () => requestAnimationFrame(follow);
    window.addEventListener("scroll", onMove, { capture: true, passive: true });
    window.addEventListener("resize", onMove);
    return () => {
      window.clearTimeout(frame);
      window.removeEventListener("scroll", onMove, { capture: true });
      window.removeEventListener("resize", onMove);
    };
  }, [stepKey, step]);

  // Each new step: the reader starts on its title (keyboard and screen readers).
  useEffect(() => {
    if (here) heading.current?.focus();
  }, [state?.at, here]);

  // Arrived: from now on, leaving this page shows the "resume" bar again.
  useEffect(() => {
    if (!here || !state?.nav) return;
    const timer = window.setTimeout(() => writeTour({ ...state, nav: false }), 0);
    return () => window.clearTimeout(timer);
  }, [here, state]);

  const go = useCallback(
    (at: number) => {
      if (!state || !tour) return;
      if (at < 0) return;
      if (at >= state.steps.length) {
        writeTour(null);
        return;
      }
      const next = tour.steps[state.steps[at]];
      const href = stepHref(next);
      // A fixed page: open it. "Any booking": stay, the staff member opens the one they want.
      const opening = !!href && !onStepPage(next, pathname, tab);
      writeTour({ ...state, at, nav: opening });
      if (opening) router.push(href);
    },
    [state, tour, pathname, tab, router],
  );
  const quit = useCallback(() => writeTour(null), []);

  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") quit();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [state, quit]);

  if (!state || !tour || !step) return null;
  // On its way to the step's page: nothing to say yet.
  if (!here && state.nav) return null;
  const total = state.steps.length;
  const last = state.at === total - 1;
  const texts = `tours.${tour.id}.steps.${step.id}` as const;
  const titleId = `${uid}-title`;

  const buttons = (
    <div className="flex flex-wrap items-center gap-2">
      {state.at > 0 && (
        <button type="button" onClick={() => go(state.at - 1)} className={BUTTON_SECONDARY}>
          {t("previous")}
        </button>
      )}
      <button
        type="button"
        onClick={() => go(state.at + 1)}
        disabled={!here}
        className={BUTTON_PRIMARY}
      >
        {last ? t("finish") : t("next")}
      </button>
      <button type="button" onClick={quit} className="text-link min-h-11 px-2 text-sm underline">
        {t("quit")}
      </button>
    </div>
  );

  // Not on the step's page: a small bar that says how to get there.
  if (!here) {
    const pick = isPickStep(step);
    const href = pick ? pickList(step) : stepHref(step)!;
    return (
      <div
        role="region"
        aria-labelledby={titleId}
        className="bg-background rounded-card shadow-raised border-t-accent fixed inset-x-4 bottom-4 z-[60] space-y-2 border border-t-4 p-4 sm:left-auto sm:max-w-md print:hidden"
      >
        <p className="text-muted text-sm">
          {t("guide")} · {t("counter", { n: state.at + 1, total })}
        </p>
        <h2 id={titleId} className={SECTION_TITLE}>
          {t(`${texts}.title` as Parameters<typeof t>[0])}
        </h2>
        <p className="text-sm">
          {pick
            ? t(step.path.startsWith("/admin/vehicles") ? "pickVehicle" : "pickBooking")
            : t("away")}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => router.push(href)} className={BUTTON_PRIMARY}>
            {pick
              ? t(step.path.startsWith("/admin/vehicles") ? "openVehicles" : "openBookings")
              : t("resume")}
          </button>
          {state.at > 0 && (
            <button type="button" onClick={() => go(state.at - 1)} className={BUTTON_SECONDARY}>
              {t("previous")}
            </button>
          )}
          <button
            type="button"
            onClick={quit}
            className="text-link min-h-11 px-2 text-sm underline"
          >
            {t("quit")}
          </button>
        </div>
      </div>
    );
  }

  // Bubble under the highlighted part when there is room, above it otherwise; on phones and with
  // nothing to point at, a panel at the bottom of the screen.
  const wide = typeof window !== "undefined" && window.innerWidth >= 640;
  // Room the bubble needs; a part taller than the screen leaves none on either side, and the
  // bubble then docks at the bottom rather than leaving the screen.
  const ROOM = 260;
  const roomBelow = rect ? window.innerHeight - rect.bottom : 0;
  const roomAbove = rect ? rect.top : 0;
  const left = rect ? Math.min(Math.max(16, rect.left), window.innerWidth - 400) : 0;
  const placed =
    rect && wide
      ? roomBelow >= ROOM
        ? { left, top: rect.bottom + 12 }
        : roomAbove >= ROOM
          ? { left, bottom: window.innerHeight - rect.top + 12 }
          : undefined
      : undefined;

  return (
    <>
      {rect && (
        // Highlight only: clicks go through to the page (pointer-events-none).
        <div
          aria-hidden="true"
          className="rounded-control ring-accent pointer-events-none fixed z-[59] shadow-[0_0_0_9999px_color-mix(in_srgb,var(--color-inverse)_35%,transparent)] ring-4 transition-[top,left,width,height] motion-reduce:transition-none print:hidden"
          style={{
            top: rect.top - 6,
            left: rect.left - 6,
            width: rect.width + 12,
            height: rect.height + 12,
          }}
        />
      )}
      <div
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        aria-describedby={`${uid}-body`}
        style={placed}
        className={`bg-background rounded-card shadow-raised border-t-accent z-[60] space-y-3 border border-t-4 p-4 print:hidden ${
          placed
            ? "fixed w-96 max-w-[calc(100vw-2rem)]"
            : "fixed inset-x-4 bottom-4 sm:mx-auto sm:max-w-lg"
        }`}
      >
        <p className="text-muted text-sm">
          {t("guide")} · {t("counter", { n: state.at + 1, total })}
        </p>
        <h2 id={titleId} ref={heading} tabIndex={-1} className={`${SECTION_TITLE} outline-none`}>
          {t(`${texts}.title` as Parameters<typeof t>[0])}
        </h2>
        <p id={`${uid}-body`} className="text-sm">
          {t(`${texts}.body` as Parameters<typeof t>[0])}
        </p>
        {missing && <p className="text-muted text-sm">{t("notOnScreen")}</p>}
        {buttons}
      </div>
    </>
  );
}
