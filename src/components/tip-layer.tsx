"use client";

import { useEffect } from "react";

/** Gap between the label and its bubble, and the margin kept from the screen edges (px). */
const GAP = 8;
const EDGE = 8;
/** Widest bubble (max-w-64; max-w-56 on phones), to keep a centred one on screen. */
const maxWidth = () => (window.innerWidth < 640 ? 224 : 256);
/** Below this much room under the label, the bubble opens above it. */
const ROOM_BELOW = 140;

/** Places a Tip's fixed bubble under its label (above it near the bottom of the screen). */
function place(tip: HTMLElement) {
  const bubble = tip.querySelector<HTMLElement>("[data-tip-bubble]");
  if (!bubble) return;
  const r = tip.getBoundingClientRect();
  const s = bubble.style;
  const above = window.innerHeight - r.bottom < ROOM_BELOW && r.top > ROOM_BELOW;
  bubble.dataset.side = above ? "top" : "bottom";
  s.top = above ? "" : `${r.bottom + GAP}px`;
  s.bottom = above ? `${window.innerHeight - r.top + GAP}px` : "";
  const align = bubble.dataset.align;
  if (align === "end") {
    s.left = "";
    s.right = `${Math.max(EDGE, window.innerWidth - r.right)}px`;
  } else if (align === "start") {
    s.right = "";
    s.left = `${Math.min(Math.max(EDGE, r.left), window.innerWidth - maxWidth() - EDGE)}px`;
  } else {
    // Centred under the label (the bubble is shifted back by half its width), kept on screen.
    const half = Math.min(maxWidth(), window.innerWidth - 2 * EDGE) / 2;
    const centre = r.left + r.width / 2;
    s.right = "";
    s.left = `${Math.min(Math.max(centre, half + EDGE), window.innerWidth - half - EDGE)}px`;
  }
}

/**
 * Every Tip of the page: places its bubble when the label is hovered or focused, follows it while
 * the page or a table scrolls, and lets Escape hide it (WCAG 1.4.13: content shown on hover must
 * be dismissable without moving; it comes back once the pointer or focus leaves). One listener
 * set for the whole page: Tip itself stays a server component.
 */
export function TipLayer() {
  useEffect(() => {
    let active: HTMLElement | null = null;
    const show = (e: Event) => {
      const tip = (e.target as Element | null)?.closest?.<HTMLElement>("[data-tip]");
      if (!tip) return;
      active = tip;
      place(tip);
    };
    const follow = () => active && place(active);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      for (const tip of document.querySelectorAll<HTMLElement>("[data-tip]")) {
        if (!tip.matches(":hover, :focus")) continue;
        tip.dataset.dismissed = "";
        const back = () => delete tip.dataset.dismissed;
        tip.addEventListener("pointerleave", back, { once: true });
        tip.addEventListener("blur", back, { once: true });
      }
    };
    document.addEventListener("pointerover", show);
    document.addEventListener("focusin", show);
    // Capture: also the scroll of a table box, which does not bubble.
    document.addEventListener("scroll", follow, { capture: true, passive: true });
    window.addEventListener("resize", follow);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerover", show);
      document.removeEventListener("focusin", show);
      document.removeEventListener("scroll", follow, { capture: true });
      window.removeEventListener("resize", follow);
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  return null;
}
