"use client";

import { useEffect } from "react";

/**
 * Agency booking form: a SAV courtesy car may leave without a return date (D42), so ticking the
 * SAV box makes "Return" optional at once, without reloading the page (the customer's details
 * already typed stay). Drives the DateField's validation copy (its `required`, hence the star,
 * globals.css `.field`) and the "unknown return" hint. The server checks the same rule again.
 */
export function OpenEndToggle({
  checkboxName,
  fieldId,
  hintId,
}: {
  checkboxName: string;
  /** Id of the element wrapping the return DateField. */
  fieldId: string;
  hintId: string;
}) {
  useEffect(() => {
    const field = document.getElementById(fieldId);
    const form = field?.closest("form");
    const box = form?.querySelector<HTMLInputElement>(`input[name="${checkboxName}"]`);
    if (!field || !box) return;
    const sync = () => {
      const open = box.checked;
      // The DateField's validation copy: the only input of the field the browser checks.
      field.querySelectorAll<HTMLInputElement>('input[aria-hidden="true"]').forEach((input) => {
        input.required = !open;
      });
      document.getElementById(hintId)?.toggleAttribute("hidden", !open);
    };
    sync();
    box.addEventListener("change", sync);
    return () => box.removeEventListener("change", sync);
  }, [checkboxName, fieldId, hintId]);
  return null;
}
