"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { BUTTON_PRIMARY } from "@/components/ui";

/** Time for the browser to start printing before the button explains the other way. */
const PRINT_START_MS = 2000;

/**
 * Opens the browser print dialog ("Save as PDF" there). Hidden on the printout itself. Safari on
 * iPhone sometimes ignores the request (problem reports of 2026-12-02): when no printing starts,
 * the button says how to print from Safari's Share menu instead.
 */
export function PrintButton({ label }: { label: string }) {
  const t = useTranslations("Common");
  const [ignored, setIgnored] = useState(false);

  function print() {
    let started = false;
    const onStart = () => {
      started = true;
    };
    const media = window.matchMedia("print");
    window.addEventListener("beforeprint", onStart, { once: true });
    media.addEventListener("change", onStart, { once: true });
    // Folded parts (the terms) go on paper in full.
    for (const d of document.querySelectorAll<HTMLDetailsElement>("details[data-print-open]"))
      d.open = true;
    window.print();
    window.setTimeout(() => {
      window.removeEventListener("beforeprint", onStart);
      media.removeEventListener("change", onStart);
      setIgnored(!started);
    }, PRINT_START_MS);
  }

  return (
    <div className="space-y-2 print:hidden">
      <button type="button" onClick={print} className={BUTTON_PRIMARY}>
        {label}
      </button>
      {ignored && (
        <p role="status" className="bg-surface rounded-card max-w-sm p-3 text-sm">
          {t("printIgnored")}
        </p>
      )}
    </div>
  );
}
