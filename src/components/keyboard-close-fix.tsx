"use client";

import { useEffect } from "react";

const EDITABLE = "input, textarea, select, [contenteditable]";

/**
 * iPhone (owner report 2026-12-24, app added to the home screen): once the on-screen keyboard
 * closes, Safari can leave the fixed bars (tab bar, docked filters) where they were while the
 * keyboard was open, in the middle of the page, until the page reloads. A scroll of one pixel
 * and back makes it place them at the foot of the screen again. Elsewhere it changes nothing.
 */
export function KeyboardCloseFix() {
  useEffect(() => {
    const vv = window.visualViewport;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const nudge = () => {
      const { scrollX: x, scrollY: y } = window;
      window.scrollTo(x, y > 0 ? y - 1 : y + 1);
      requestAnimationFrame(() => window.scrollTo(x, y));
    };
    // After the keyboard's closing animation, and only if no other field took the focus.
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!document.activeElement?.matches(EDITABLE)) nudge();
      }, 350);
    };
    const onFocusOut = (e: FocusEvent) => {
      if ((e.target as Element | null)?.matches?.(EDITABLE)) later();
    };
    // The keyboard closed without a blur (e.g. its "done" key): the visible height grows back.
    let lastHeight = vv?.height ?? 0;
    const onResize = () => {
      if (!vv) return;
      if (vv.height > lastHeight + 100) later();
      lastHeight = vv.height;
    };

    document.addEventListener("focusout", onFocusOut);
    vv?.addEventListener("resize", onResize);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("focusout", onFocusOut);
      vv?.removeEventListener("resize", onResize);
    };
  }, []);
  return null;
}
