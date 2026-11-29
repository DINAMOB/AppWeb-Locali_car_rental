"use client";

import { useActionState, useId, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { BUTTON_PRIMARY, LABEL } from "@/components/ui";

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

/** "changed": an amendment arrived while the page was open; the page now shows it. */
export type SignContractState = { error?: "invalid" | "changed" };

const noSubscribe = () => () => {};

/**
 * The customer signs: their name typed, and an explicit agreement. Never pre-ticked.
 * On phones the "Sign" button sits in a bar at the bottom of the screen, under the thumb,
 * wherever the reader is in the contract; it submits this form, so an empty name or an
 * unticked box is pointed out by the browser as usual.
 */
export function SignContractForm({
  action,
  labels,
}: {
  action: (prev: SignContractState, formData: FormData) => Promise<SignContractState>;
  labels: { name: string; consent: string; submit: string; error: string; changed: string };
}) {
  const [state, run, pending] = useActionState(action, {});
  const formId = useId();
  // The bar goes to <body> (fixed, out of the contract's layout): only once in the browser.
  const inBrowser = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
  const error = state.error ? (state.error === "changed" ? labels.changed : labels.error) : null;
  return (
    <>
      <form id={formId} action={run} className="bg-surface rounded-card space-y-4 p-4 print:hidden">
        <label className="block max-w-md">
          <span className={`${LABEL} text-muted mb-1 block`}>{labels.name}</span>
          <input name="name" required minLength={2} maxLength={120} className={INPUT} />
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="consent"
            required
            className="accent-link mt-0.5 size-6 shrink-0"
          />
          <span>{labels.consent}</span>
        </label>
        {/* Wide screens: the button stays in the form. */}
        <div className="flex flex-wrap items-center gap-3 max-md:hidden">
          <button type="submit" disabled={pending} className={BUTTON_PRIMARY}>
            {labels.submit}
          </button>
          {error && (
            <span role="alert" className="text-danger text-sm">
              {error}
            </span>
          )}
        </div>
      </form>
      {inBrowser &&
        createPortal(
          <>
            {/* Room under the page's last line, so the bar never hides it. */}
            <div aria-hidden="true" className="h-28 md:hidden print:hidden" />
            <div className="bg-background shadow-raised fixed inset-x-0 bottom-0 z-[55] space-y-2 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden print:hidden">
              {error && (
                <p role="alert" className="text-danger text-sm">
                  {error}
                </p>
              )}
              <button
                type="submit"
                form={formId}
                disabled={pending}
                className={`${BUTTON_PRIMARY} w-full`}
              >
                {labels.submit}
              </button>
            </div>
          </>,
          document.body,
        )}
    </>
  );
}
