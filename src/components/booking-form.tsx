"use client";

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";
import type {
  BookingFormError,
  BookingFormState,
} from "@/app/[locale]/(public)/book/[vehicleId]/actions";
import { BUTTON_PRIMARY } from "@/components/ui";
import { ELAPSED_FIELD, HONEYPOT_FIELD } from "@/lib/bot-check";
import { useFieldError } from "@/lib/form-errors";
import { OPTION_FIELD } from "@/lib/rental-options";

/**
 * Order form of the booking page: the period as hidden fields (the Server Action parses it
 * again), the terms checkbox passed as children, the submit button. Texts come translated
 * from the page.
 */
export function BookingForm({
  action,
  period,
  optionIds = [],
  expectedTotalCents,
  labels,
  errors,
  errorFields = {},
  children,
}: {
  action: (prev: BookingFormState, formData: FormData) => Promise<BookingFormState>;
  period: Record<string, string>;
  /** Options ticked in the summary (D47), priced in the total below. */
  optionIds?: string[];
  /** The total shown in the summary: the server refuses the order if it has changed since. */
  expectedTotalCents: number;
  labels: { submit: string; submitting: string };
  errors: Partial<Record<BookingFormError, string>>;
  /** The field behind an error: brought back in red after a refusal (lib/form-errors.ts). */
  errorFields?: Partial<Record<BookingFormError, string>>;
  children: ReactNode;
}) {
  const [state, run, pending] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null);
  useFieldError(form, state, errorFields);
  // When the form appeared: the server refuses an order sent faster than a person can (bot-check).
  const openedAt = useRef(0);
  useEffect(() => {
    openedAt.current = Date.now();
  }, []);
  return (
    <form
      ref={form}
      // Not <form action>: React would untick the terms box after a refusal.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        formData.set(ELAPSED_FIELD, String(Date.now() - openedAt.current));
        startTransition(() => run(formData));
      }}
      className="space-y-5"
    >
      {Object.entries(period).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {optionIds.map((id) => (
        <input key={id} type="hidden" name={OPTION_FIELD} value={id} />
      ))}
      <input type="hidden" name="expectedTotalCents" value={expectedTotalCents} />
      {/* Robot trap (bot-check): off screen, out of the tab order, hidden from screen readers. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <input type="text" name={HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
      {children}
      {/* The last thing of the page, under the thumb on a phone: tall and full width. */}
      <button
        type="submit"
        disabled={pending}
        className={`${BUTTON_PRIMARY} min-h-14 w-full text-base`}
      >
        {pending ? labels.submitting : labels.submit}
      </button>
      <p role="alert" aria-live="polite" className="text-danger text-sm empty:hidden">
        {state.error && errors[state.error]}
      </p>
    </form>
  );
}
