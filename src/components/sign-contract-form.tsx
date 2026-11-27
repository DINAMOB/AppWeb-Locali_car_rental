"use client";

import { useActionState } from "react";
import { BUTTON_PRIMARY, LABEL } from "@/components/ui";

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

/** "changed": an amendment arrived while the page was open; the page now shows it. */
export type SignContractState = { error?: "invalid" | "changed" };

/** The customer signs: their name typed, and an explicit agreement. Never pre-ticked. */
export function SignContractForm({
  action,
  labels,
}: {
  action: (prev: SignContractState, formData: FormData) => Promise<SignContractState>;
  labels: { name: string; consent: string; submit: string; error: string; changed: string };
}) {
  const [state, run, pending] = useActionState(action, {});
  return (
    <form action={run} className="bg-surface rounded-card space-y-4 p-4 print:hidden">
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
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={BUTTON_PRIMARY}>
          {labels.submit}
        </button>
        {state.error && (
          <span role="alert" className="text-danger text-sm">
            {state.error === "changed" ? labels.changed : labels.error}
          </span>
        )}
      </div>
    </form>
  );
}
