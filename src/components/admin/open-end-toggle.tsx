"use client";

import { useEffect } from "react";

/**
 * Agency booking form: a SAV courtesy car may leave without a return date (D42), so ticking the
 * SAV box makes "Return" optional at once, without reloading the page (the customer's details
 * already typed stay). Drives the DateField's validation copy (its `required`, hence the star,
 * globals.css `.field`) and the "unknown return" hint. The server checks the same rule again.
 * `exclusiveWith` names a box that cannot be ticked together with this one (a paper rental is
 * never a SAV courtesy car): ticking either one unticks the other.
 */
export function OpenEndToggle({
  checkboxName,
  fieldId,
  hintId,
  exclusiveWith,
}: {
  checkboxName: string;
  /** Id of the element wrapping the return DateField. */
  fieldId: string;
  hintId: string;
  exclusiveWith?: string;
}) {
  useEffect(() => {
    const field = document.getElementById(fieldId);
    const form = field?.closest("form");
    const box = form?.querySelector<HTMLInputElement>(`input[name="${checkboxName}"]`);
    const other = exclusiveWith
      ? form?.querySelector<HTMLInputElement>(`input[name="${exclusiveWith}"]`)
      : null;
    if (!field || !box) return;
    const sync = () => {
      const open = box.checked;
      // The DateField's validation copy: the only input of the field the browser checks.
      field.querySelectorAll<HTMLInputElement>('input[aria-hidden="true"]').forEach((input) => {
        input.required = !open;
      });
      document.getElementById(hintId)?.toggleAttribute("hidden", !open);
    };
    const onBox = () => {
      if (box.checked && other) other.checked = false;
      sync();
    };
    const onOther = () => {
      if (other?.checked) box.checked = false;
      sync();
    };
    sync();
    box.addEventListener("change", onBox);
    other?.addEventListener("change", onOther);
    return () => {
      box.removeEventListener("change", onBox);
      other?.removeEventListener("change", onOther);
    };
  }, [checkboxName, fieldId, hintId, exclusiveWith]);
  return null;
}
