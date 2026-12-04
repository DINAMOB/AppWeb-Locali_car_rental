"use client";

import { useSyncExternalStore } from "react";

function subscribeScroll(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}

/**
 * Home page "scroll down" cue: a mouse whose wheel glows and rolls, at the foot of the title band
 * (absolute: a cue pinned to the screen covered the headline on short screens). It fades in shortly after the page,
 * and leaves as soon as the visitor scrolls. Not on phones: the hero is short there and the next
 * section already shows.
 */
export function ScrollCue({ label, target }: { label: string; target: string }) {
  const scrolled = useSyncExternalStore(
    subscribeScroll,
    () => window.scrollY > 40,
    () => false, // server render: top of the page
  );
  return (
    <a
      href={`#${target}`}
      onClick={(e) => {
        e.preventDefault();
        document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }}
      aria-hidden={scrolled}
      tabIndex={scrolled ? -1 : undefined}
      className={`text-inverse-foreground hover:text-inverse-accent bg-inverse/70 shadow-raised focus-visible:outline-inverse-foreground focus-visible:ring-accent motion-safe:animate-cue-in absolute bottom-6 left-1/2 z-20 flex min-h-11 -translate-x-1/2 items-center gap-3 rounded-full px-4 py-2 text-xs font-medium tracking-[0.12em] uppercase backdrop-blur-sm transition-[opacity,translate,color] duration-300 focus-visible:shadow-none focus-visible:ring-2 max-md:hidden print:hidden ${
        scrolled ? "pointer-events-none translate-y-4 opacity-0" : "opacity-100"
      }`}
    >
      <svg aria-hidden="true" viewBox="0 0 24 36" className="h-8 w-[1.375rem]" fill="none">
        <rect
          x="1.5"
          y="1.5"
          width="21"
          height="33"
          rx="10.5"
          stroke="currentColor"
          strokeWidth="2"
        />
        <rect
          x="10"
          y="7"
          width="4"
          height="8"
          rx="2"
          className="text-inverse-accent motion-safe:animate-scroll-wheel fill-current drop-shadow-[0_0_8px_currentColor]"
        />
      </svg>
      {label}
    </a>
  );
}
