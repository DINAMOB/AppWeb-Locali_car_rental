"use client";

import { startTransition, useActionState, useRef, type ReactNode } from "react";
import type {
  BookingFormError,
  BookingFormState,
} from "@/app/[locale]/(public)/book/[vehicleId]/actions";
import { BUTTON_PRIMARY } from "@/components/ui";
import { useFieldError } from "@/lib/form-errors";

/**
 * Order form of the booking page: the period as hidden fields (the Server Action parses it
 * again), the terms checkbox passed as children, the submit button. Texts come translated
 * from the page.
 */
export function BookingForm({
  action,
  period,
  expectedTotalCents,
  labels,
  errors,
  errorFields = {},
  children,
}: {
  action: (prev: BookingFormState, formData: FormData) => Promise<BookingFormState>;
  period: Record<string, string>;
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
  return (
    <form
      ref={form}
      // Not <form action>: React would untick the terms box after a refusal.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => run(formData));
      }}
      className="space-y-5"
    >
      {Object.entries(period).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <input type="hidden" name="expectedTotalCents" value={expectedTotalCents} />
      {children}
      <button type="submit" disabled={pending} className={`${BUTTON_PRIMARY} w-full`}>
        {pending ? labels.submitting : labels.submit}
      </button>
      <p role="alert" aria-live="polite" className="text-danger text-sm empty:hidden">
        {state.error && errors[state.error]}
      </p>
    </form>
  );
}
