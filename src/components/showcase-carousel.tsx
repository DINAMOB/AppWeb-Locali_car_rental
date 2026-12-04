"use client";

import { useState, useSyncExternalStore, type CSSProperties } from "react";
import { VehicleImage } from "@/components/vehicle-image";
import { Link } from "@/i18n/navigation";

export type ShowcaseVehicle = {
  id: string;
  name: string;
  imageUrl: string | null;
  price: string;
  /** List of the vehicles of the same category. */
  href: string;
};

type Labels = { title: string; pause: string; play: string; noneToday: string };

/** Cards per row copy: enough to cover the rotated, 250 %-wide row without a gap. */
const MIN_CARDS_PER_ROW = 10;
const ROWS = 4;
/** Seconds a card takes to cross its own width; rows get slightly different speeds. */
const SECONDS_PER_CARD = 5;

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function useReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => true, // server render: static until the browser says otherwise
  );
}

/** Repeats the vehicles, starting at `offset`, until the row is long enough. */
function fillRow(vehicles: ShowcaseVehicle[], offset: number) {
  const row: ShowcaseVehicle[] = [];
  for (let i = 0; row.length < Math.max(MIN_CARDS_PER_ROW, vehicles.length); i++) {
    row.push(vehicles[(i + offset) % vehicles.length]);
  }
  return row;
}

/**
 * Desktop home showcase of what is free today: diagonal rows of cards blended into the page
 * background: no box, top, bottom and left edges faded with a mask, the right side running
 * off the page (the home page glues it to the window edge). A card leads to the vehicles of
 * its category.
 * Rows stop while hovered, have a pause button (WCAG 2.2.2) and do not move at all for
 * visitors who asked to reduce motion.
 *
 * The moving cards are mouse shortcuts only (hidden from screen readers, out of the tab
 * order: a duplicated, moving list is unusable with a keyboard). The search form next to
 * it and the category filter of /cars give the same access.
 */
export function ShowcaseCarousel({
  vehicles,
  labels,
}: {
  vehicles: ShowcaseVehicle[];
  labels: Labels;
}) {
  const [paused, setPaused] = useState(false);
  const reducedMotion = useReducedMotion();

  if (vehicles.length === 0) {
    return (
      <section aria-label={labels.title} className="flex h-[40rem] items-center justify-center">
        <p className="text-center text-lg">{labels.noneToday}</p>
      </section>
    );
  }

  return (
    <section aria-label={labels.title} className="relative">
      <div className="group/marquee relative h-[40rem] [mask-image:linear-gradient(to_bottom,transparent,black_12%,black_88%,transparent),linear-gradient(to_right,transparent,black_12%)] [mask-composite:intersect]">
        <Marquee vehicles={vehicles} moving={!paused && !reducedMotion} interactive />
      </div>
      {!reducedMotion && (
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-label={paused ? labels.play : labels.pause}
          className="border-field bg-field-background hover:bg-background focus-visible:ring-accent absolute top-0 right-4 flex size-11 items-center justify-center rounded-full border focus-visible:ring-2 focus-visible:outline-none"
        >
          {paused ? <PlayIcon /> : <PauseIcon />}
        </button>
      )}
    </section>
  );
}

/**
 * Phone home page: the same diagonal rows, full screen behind the content, in place of the
 * background photo. Decoration only: not clickable, hidden from screen readers. A veil in
 * the page colour keeps the text on top readable.
 */
export function ShowcaseBackground({ vehicles }: { vehicles: ShowcaseVehicle[] }) {
  const reducedMotion = useReducedMotion();
  if (vehicles.length === 0) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10">
      <Marquee vehicles={vehicles} moving={!reducedMotion} interactive={false} />
      <div className="bg-background/80 absolute inset-0" />
    </div>
  );
}

function Marquee({
  vehicles,
  moving,
  interactive,
}: {
  vehicles: ShowcaseVehicle[];
  moving: boolean;
  /** Cards link to their category (mouse only); false for the phone background. */
  interactive: boolean;
}) {
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden">
      <div className="absolute top-1/2 left-1/2 flex w-[250%] -translate-x-1/2 -translate-y-1/2 -rotate-12 flex-col gap-5">
        {Array.from({ length: ROWS }, (_, r) => {
          const cards = fillRow(vehicles, r);
          const style = {
            "--marquee-duration": `${cards.length * SECONDS_PER_CARD + r * 8}s`,
          } as CSSProperties;
          return (
            <div key={r} className="flex overflow-hidden">
              <div
                style={style}
                className={`flex w-max shrink-0 group-hover/marquee:[animation-play-state:paused] ${
                  r % 2 === 0 ? "animate-marquee-left" : "animate-marquee-right"
                } ${moving ? "" : "[animation-play-state:paused]"}`}
              >
                {[0, 1].map((copy) =>
                  cards.map((v, i) => (
                    <Card key={`${copy}-${i}`} vehicle={v} interactive={interactive} />
                  )),
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Card({ vehicle, interactive }: { vehicle: ShowcaseVehicle; interactive: boolean }) {
  const content = (
    <>
      <VehicleImage src={vehicle.imageUrl} sizes="256px" />
      <div className="space-y-0.5 px-3 py-2">
        <p className="truncate text-sm font-semibold">{vehicle.name}</p>
        <p className="text-muted text-sm">{vehicle.price}</p>
      </div>
    </>
  );
  const card =
    "bg-background mr-5 block w-48 shrink-0 overflow-hidden rounded-lg shadow-lg sm:w-56 lg:w-64";
  return interactive ? (
    <Link
      href={vehicle.href}
      tabIndex={-1}
      className={`${card} transition-transform hover:scale-105`}
    >
      {content}
    </Link>
  ) : (
    <div className={card}>{content}</div>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}
