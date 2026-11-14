"use client";

import { startTransition, useActionState } from "react";
import { DateTimeField, type DateTimeFieldLabels } from "@/components/date-time-field";
import { BUTTON_PRIMARY, LABEL } from "@/components/ui";
import { TIME_SLOTS } from "@/lib/rental-search";

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

export type ExtensionFormState = { error?: string; sent?: boolean };

/**
 * New return date and time, in agency time. Shared by the customer (a request) and staff (an
 * extension decided at once). Texts come translated; the Server Action re-checks everything.
 * With `picker` (customer side) the date is chosen in the brand's calendar, like the search;
 * without it (agency, at the counter) plain inputs that are quicker to type into.
 */
export function ExtensionForm({
  action,
  defaults,
  picker,
  labels,
}: {
  action: (prev: ExtensionFormState, formData: FormData) => Promise<ExtensionFormState>;
  defaults: { date: string; time: string };
  /** Brand calendar: its texts, and the first day that can be picked (the current return day). */
  picker?: { labels: DateTimeFieldLabels; minDay: string };
  labels: {
    date: string;
    time: string;
    submit: string;
    sent?: string;
    errors: Record<string, string>;
  };
}) {
  const [state, run, pending] = useActionState(action, {});
  const slots = TIME_SLOTS.includes(defaults.time) ? TIME_SLOTS : [...TIME_SLOTS, defaults.time];
  return (
    <form
      // Not <form action>: React would empty the date typed after a refusal.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => run(formData));
      }}
      className="flex flex-wrap items-end gap-3"
    >
      {picker ? (
        // Fields "end" and "endTime": read by parseNewEnd (src/lib/extension.ts).
        <fieldset className="min-w-60 flex-1 sm:max-w-80">
          <legend className={`${LABEL} text-muted mb-1`}>{picker.labels.legend}</legend>
          <DateTimeField
            name="end"
            look="field"
            defaultDate={defaults.date}
            defaultTime={defaults.time}
            minDay={picker.minDay}
            labels={picker.labels}
          />
        </fieldset>
      ) : (
        <>
          <label className="min-w-40">
            <span className={`${LABEL} text-muted mb-1 block`}>{labels.date}</span>
            <input
              type="date"
              name="date"
              required
              defaultValue={defaults.date}
              className={INPUT}
            />
          </label>
          <label className="w-28">
            <span className={`${LABEL} text-muted mb-1 block`}>{labels.time}</span>
            <select name="time" defaultValue={defaults.time} className={INPUT}>
              {slots.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <button type="submit" disabled={pending} className={BUTTON_PRIMARY}>
        {labels.submit}
      </button>
      <p aria-live="polite" className="w-full text-sm empty:hidden">
        {state.error ? (
          <span className="text-danger">{labels.errors[state.error] ?? labels.errors.default}</span>
        ) : state.sent && labels.sent ? (
          labels.sent
        ) : null}
      </p>
    </form>
  );
}
