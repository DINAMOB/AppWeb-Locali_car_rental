"use client";

import { startTransition, useActionState, useState } from "react";
import { DateTimeField, type DateTimeFieldLabels } from "@/components/date-time-field";
import { BUTTON_PRIMARY, FIELD_CONTROL, FIELD_PICKER } from "@/components/ui";
import { TIME_SLOTS } from "@/lib/rental-search";
import { DateField } from "@/components/date-field";
import { Field } from "@/components/field";

export type ExtensionFormState = { error?: string; sent?: boolean };

/**
 * New return date and time, in agency time. Shared by the customer (a request) and staff (an
 * extension decided at once). Texts come translated; the Server Action re-checks everything.
 * With `picker` (customer side) the date is chosen in the brand's calendar, like the search;
 * without it (agency, at the counter) plain inputs that are quicker to type into.
 * `openEnd` (courtesy car, D80): a box "return not known" replaces the new date.
 */
export function ExtensionForm({
  action,
  defaults,
  picker,
  openEnd,
  labels,
}: {
  action: (prev: ExtensionFormState, formData: FormData) => Promise<ExtensionFormState>;
  defaults: { date: string; time: string };
  /** Brand calendar: its texts, and the first day that can be picked (the current return day). */
  picker?: { labels: DateTimeFieldLabels; minDay: string };
  openEnd?: { label: string; hint: string; confirm: string };
  labels: {
    date: string;
    time: string;
    submit: string;
    sent?: string;
    errors: Record<string, string>;
  };
}) {
  const [state, run, pending] = useActionState(action, {});
  const [noEnd, setNoEnd] = useState(false);
  const slots = TIME_SLOTS.includes(defaults.time) ? TIME_SLOTS : [...TIME_SLOTS, defaults.time];
  return (
    <form
      // Not <form action>: React would empty the date typed after a refusal.
      onSubmit={(e) => {
        e.preventDefault();
        if (noEnd && openEnd && !window.confirm(openEnd.confirm)) return;
        const formData = new FormData(e.currentTarget);
        startTransition(() => run(formData));
      }}
      className="flex flex-wrap items-end gap-3"
    >
      {openEnd && (
        <div className="w-full">
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              name="openEnd"
              checked={noEnd}
              onChange={(e) => setNoEnd(e.target.checked)}
              className="accent-link size-6 shrink-0"
            />
            {openEnd.label}
          </label>
          {noEnd && <p className="text-muted text-sm">{openEnd.hint}</p>}
        </div>
      )}
      {noEnd ? null : picker ? (
        // Fields "end" and "endTime": read by parseNewEnd (src/lib/extension.ts).
        <fieldset className="min-w-60 flex-1 sm:max-w-80">
          <legend className="sr-only">{picker.labels.legend}</legend>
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
          <Field label={labels.date} className="min-w-40">
            <DateField
              name="date"
              required
              min="today"
              defaultValue={defaults.date}
              className={FIELD_PICKER}
            />
          </Field>
          <Field label={labels.time} className="w-28">
            <select name="time" defaultValue={defaults.time} className={FIELD_CONTROL}>
              {slots.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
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
