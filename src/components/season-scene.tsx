"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import {
  SEASON_STILL_KEY,
  seasonArt,
  seasonPlace,
  type SeasonName,
} from "@/lib/client-environment";
import { startSeason, type SeasonEngine } from "@/lib/season-engine";

/** "1" once the visitor stopped the animation; told to every reader of the page. */
const listeners = new Set<() => void>();
let stillMemory: string | null = null;
function readStill() {
  try {
    return localStorage.getItem(SEASON_STILL_KEY);
  } catch {
    return stillMemory; // private browsing: kept for the visit
  }
}
function writeStill(value: string | null) {
  stillMemory = value;
  try {
    if (value) localStorage.setItem(SEASON_STILL_KEY, value);
    else localStorage.removeItem(SEASON_STILL_KEY);
  } catch {}
  listeners.forEach((l) => l());
}
const subscribeStill = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const REDUCED = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (l: () => void) => {
  const query = matchMedia(REDUCED);
  query.addEventListener("change", l);
  return () => query.removeEventListener("change", l);
};

/**
 * What the visitor sees of the season. All of it is decoration: nothing takes a click but the toy
 * (the Christmas tree…) and the stop button in the footer. Quiet pages (order, signature, sign-in,
 * back office) keep the garland and the hat only: nothing falls where people type, pay or work.
 */
export function SeasonScene({
  theme,
  labels,
}: {
  theme: SeasonName;
  labels: { toy: string; stop: string; start: string };
}) {
  const place = seasonPlace(usePathname());
  const reduced = useSyncExternalStore(
    subscribeReduced,
    () => matchMedia(REDUCED).matches,
    () => true,
  );
  const stopped = useSyncExternalStore(subscribeStill, readStill, () => "1") === "1";
  const still = stopped || reduced;
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<SeasonEngine | null>(null);
  const [slots, setSlots] = useState<{ header: Element | null; footer: Element | null }>();

  // The hat is drawn by globals.css on every .season-profile, from this attribute.
  useEffect(() => {
    if (place === "none") return;
    const root = document.documentElement;
    root.dataset.season = theme;
    return () => {
      delete root.dataset.season;
    };
  }, [place, theme]);

  useEffect(() => {
    document.documentElement.toggleAttribute("data-season-still", still);
  }, [still]);

  // The header and the footer come from the server: their slots are found once mounted.
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      setSlots({
        header: document.querySelector("[data-season-toy]"),
        footer: document.querySelector("[data-season-stop]"),
      }),
    );
    return () => cancelAnimationFrame(frame);
  }, []);

  const live = place === "full" && !still;
  useEffect(() => {
    if (!live || !canvas.current) return;
    const running = startSeason(canvas.current, theme);
    engine.current = running;
    return () => {
      engine.current = null;
      running.stop();
    };
  }, [live, theme]);

  if (place === "none") return null;

  function shake(e: MouseEvent<HTMLButtonElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    engine.current?.burst(box);
    if (!still) {
      e.currentTarget.querySelector("img")?.animate(
        [0, -7, 6, -4, 3, 0].map((deg) => ({ transform: `rotate(${deg}deg)` })),
        { duration: 550, easing: "ease-out" },
      );
    }
  }
  const toy = (className: string, height: number) => (
    <button
      type="button"
      onClick={shake}
      aria-label={labels.toy}
      title={labels.toy}
      className={`cursor-pointer place-items-end justify-center print:hidden ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a small SVG of the site itself */}
      <img
        src={seasonArt(theme, "toy")}
        alt=""
        width={(height * 100) / 130}
        height={height}
        draggable={false}
        className="origin-bottom"
      />
    </button>
  );

  return (
    <>
      <div aria-hidden="true" className="season-garland print:hidden" />
      {place === "full" && !still && (
        <>
          <canvas
            ref={canvas}
            aria-hidden="true"
            data-season-canvas
            className="pointer-events-none fixed inset-x-0 bottom-0 z-[35] h-dvh w-full print:hidden"
          />
          {/* Very wide screens: it stands at the foot of the window, in the page's own margin.
              Elsewhere there is no free margin: it stands in the header. */}
          {toy("season-toy-ground fixed bottom-0 left-2 z-[34] hidden", 104)}
          {slots?.header &&
            createPortal(toy("season-toy-header grid min-h-11 min-w-11", 38), slots.header)}
        </>
      )}
      {place === "full" &&
        !reduced &&
        slots?.footer &&
        createPortal(
          <button
            type="button"
            onClick={() => writeStill(stopped ? null : "1")}
            className="hover:text-inverse-foreground inline-flex min-h-11 items-center underline underline-offset-2"
          >
            {stopped ? labels.start : labels.stop}
          </button>,
          slots.footer,
        )}
    </>
  );
}
