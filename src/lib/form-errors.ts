import { useEffect, type RefObject } from "react";

/**
 * A field the server refused: framed in red and brought back into view, focused (owner request:
 * "red, and back to the error"). The red goes as soon as the field changes. Browser checks
 * (required, min, pattern) need nothing: the browser goes back to them, CSS :user-invalid paints them.
 */
export function showFieldError(form: HTMLFormElement | null, name: string | undefined) {
  if (!form || !name) return;
  const element = form.elements.namedItem(name);
  const target = element instanceof RadioNodeList ? element[0] : element;
  if (!(target instanceof HTMLElement)) return;
  const box = (target.closest(".field") as HTMLElement | null) ?? target;
  box.dataset.invalid = "";
  if (box === target) target.setAttribute("aria-invalid", "true");
  const clear = () => {
    delete box.dataset.invalid;
    target.removeAttribute("aria-invalid");
    box.removeEventListener("input", clear);
    box.removeEventListener("change", clear);
  };
  box.addEventListener("input", clear);
  box.addEventListener("change", clear);
  // At once: a smooth scroll is cut short when the page renders again after the answer.
  box.scrollIntoView({ block: "center" });
  const focusable = box.matches("input, select, textarea, button")
    ? box
    : box.querySelector<HTMLElement>(
        'input:not([type="hidden"]):not([tabindex="-1"]), select, textarea, button',
      );
  focusable?.focus({ preventScroll: true });
}

/**
 * After each answer of a Server Action: the field behind its error, if the map names one.
 * `state` is the action's state object (a new one each answer, so the same error shows again).
 */
export function useFieldError(
  form: RefObject<HTMLFormElement | null>,
  state: { error?: string } | undefined,
  fields: Partial<Record<string, string>>,
) {
  useEffect(() => {
    if (state?.error) showFieldError(form.current, fields[state.error]);
    // `fields` is a constant map; the state object changes on every answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
}
