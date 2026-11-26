"use client";

import { useEffect } from "react";

/**
 * Escape hides the Tip bubble under the pointer or the focus (WCAG 1.4.13: content shown on
 * hover must be dismissable without moving). It comes back once the pointer or focus leaves.
 * One listener for the whole page: Tip itself stays a server component.
 */
export function TipDismiss() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      for (const tip of document.querySelectorAll<HTMLElement>("[data-tip]")) {
        if (!tip.matches(":hover, :focus")) continue;
        tip.dataset.dismissed = "";
        const show = () => delete tip.dataset.dismissed;
        tip.addEventListener("pointerleave", show, { once: true });
        tip.addEventListener("blur", show, { once: true });
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return null;
}
