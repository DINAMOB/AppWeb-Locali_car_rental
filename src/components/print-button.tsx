"use client";

import { BUTTON_PRIMARY } from "@/components/ui";

/** Opens the browser print dialog ("Save as PDF" there). Hidden on the printout itself. */
export function PrintButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className={`${BUTTON_PRIMARY} print:hidden`}
    >
      {label}
    </button>
  );
}
