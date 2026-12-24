"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { BUTTON_PRIMARY } from "./ui";

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([type="hidden"]),select,textarea';

/**
 * Phones: a block that opens as a sheet from the bottom of the screen, within thumb reach. From lg
 * up the same block sits in the page (its form fields exist once, whatever the screen). Open: the
 * focus goes in and stays in, Escape and the dimmed page close it, the page behind does not scroll.
 * Without JavaScript the block simply shows in the page.
 */
export function Sheet({
  open,
  onClose,
  title,
  closeLabel,
  submitLabel,
  extra,
  className = "",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  /** The button at the foot of the sheet: it closes it. */
  submitLabel: ReactNode;
  /** Beside the title: "Clear all". */
  extra?: ReactNode;
  /** Layout of the block in the page, from lg up. */
  className?: string;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const box = panel.current;
    box?.querySelector<HTMLElement>("[data-sheet-title]")?.focus({ preventScroll: true });
    document.documentElement.style.overflow = "hidden";
    const wide = window.matchMedia("(min-width: 64rem)");
    const onWide = () => wide.matches && close.current();
    wide.addEventListener("change", onWide);
    const onKey = (e: KeyboardEvent) => {
      // A date panel open inside the sheet closes first, on its own.
      const inner = document.activeElement?.closest('[role="dialog"]');
      if (e.key === "Escape" && (!inner || inner === box)) close.current();
      if (e.key !== "Tab" || !box) return;
      const stops = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.offsetParent !== null || el.getClientRects().length > 0,
      );
      const first = stops[0];
      const last = stops.at(-1);
      const at = document.activeElement;
      if (!first || !last) return;
      if (e.shiftKey && (at === first || !box.contains(at) || at?.tagName === "H2")) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (at === last || !box.contains(at))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.documentElement.style.overflow = "";
      wide.removeEventListener("change", onWide);
      document.removeEventListener("keydown", onKey);
      before?.focus({ preventScroll: true });
    };
  }, [open]);

  return (
    <>
      <noscript>
        <style>{`[data-sheet]{display:block!important;position:static!important}`}</style>
      </noscript>
      {open && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={closeLabel}
          onClick={onClose}
          className="bg-inverse/60 fixed inset-0 z-[55] cursor-default lg:hidden"
        />
      )}
      <div
        ref={panel}
        data-sheet
        role={open ? "dialog" : undefined}
        aria-modal={open || undefined}
        aria-label={open ? title : undefined}
        className={`max-lg:bg-background max-lg:rounded-t-panel max-lg:shadow-raised max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-[56] max-lg:max-h-[calc(100dvh-1.5rem)] max-lg:space-y-5 max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:px-5 max-lg:pt-5 max-lg:pb-[calc(1rem+env(safe-area-inset-bottom))] ${open ? "" : "max-lg:hidden"} ${className}`}
      >
        <div className="flex min-h-11 items-center justify-between gap-4 lg:hidden">
          <h2 data-sheet-title tabIndex={-1} className="font-display text-3xl outline-none">
            {title}
          </h2>
          {extra}
        </div>
        {children}
        <button type="button" onClick={onClose} className={`${BUTTON_PRIMARY} w-full lg:hidden`}>
          {submitLabel}
        </button>
      </div>
    </>
  );
}
