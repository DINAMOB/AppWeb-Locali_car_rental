"use client";

import { startTransition, useActionState, useState } from "react";
import { DateField } from "@/components/date-field";
import { Field } from "@/components/field";
import { BUTTON_PRIMARY, FIELD_CONTROL, FIELD_PICKER } from "@/components/ui";
import { TIME_SLOTS } from "@/lib/rental-search";

export type RescheduleFormState = { error?: string; done?: boolean };

type Labels = {
  departure: string;
  return: string;
  date: string;
  time: string;
  rate: string;
  rateNote: string;
  submit: string;
  confirm: string;
  done: string;
  errors: Record<string, string>;
};

/**
 * New departure and return of a booking (D36), in agency time, typed at the counter, and the daily
 * rate (owner request; a reason when it changes). Texts come translated; the Server Action
 * re-checks everything and reprices.
 */
export function RescheduleForm({
  action,
  defaults,
  labels,
  startFixed = false,
  rateFixed = false,
  openEnd,
}: {
  action: (prev: RescheduleFormState, formData: FormData) => Promise<RescheduleFormState>;
  defaults: {
    start: { date: string; time: string };
    end: { date: string; time: string };
    /** Agreed daily rate in euros, as typed ("29,00"). */
    rate: string;
  };
  labels: Labels;
  /** The car is out: the departure happened, only the return moves (sent unchanged). */
  startFixed?: boolean;
  /** Courtesy car: the partner's rate (D34), sent unchanged. */
  rateFixed?: boolean;
  /** Courtesy car (SAV, D77): its return may be unknown, a box then replaces the return fields. */
  openEnd?: { checked: boolean; label: string; hint: string; confirm: string };
}) {
  const [state, run, pending] = useActionState(action, {});
  const [noEnd, setNoEnd] = useState(openEnd?.checked ?? false);
  const slots = (time: string) => (TIME_SLOTS.includes(time) ? TIME_SLOTS : [...TIME_SLOTS, time]);
  const moment = (name: "start" | "end", legend: string, value: { date: string; time: string }) => (
    <fieldset className="flex flex-wrap items-end gap-3">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <Field label={labels.date} className="min-w-40">
        <DateField
          name={`${name}Date`}
          required
          min="today"
          after={name === "end" ? "startDate" : undefined}
          className={FIELD_PICKER}
          defaultValue={value.date}
        />
      </Field>
      <Field label={labels.time} className="w-28">
        <select name={`${name}Time`} defaultValue={value.time} className={FIELD_CONTROL}>
          {slots(value.time).map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </Field>
    </fieldset>
  );
  return (
    <form
      // Not <form action>: React would empty the dates typed after a refusal.
      onSubmit={(e) => {
        e.preventDefault();
        if (!window.confirm(noEnd && openEnd ? openEnd.confirm : labels.confirm)) return;
        const formData = new FormData(e.currentTarget);
        startTransition(() => run(formData));
      }}
      className="space-y-4"
    >
      {startFixed ? (
        <>
          <input type="hidden" name="startDate" value={defaults.start.date} />
          <input type="hidden" name="startTime" value={defaults.start.time} />
        </>
      ) : (
        moment("start", labels.departure, defaults.start)
      )}
      {openEnd && (
        <div>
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
      {!noEnd && moment("end", labels.return, defaults.end)}
      {rateFixed ? (
        <input type="hidden" name="rate" value={defaults.rate} />
      ) : (
        <div className="grid max-w-xl gap-3 sm:grid-cols-[10rem_1fr]">
          <Field label={labels.rate}>
            <input
              name="rate"
              required
              inputMode="decimal"
              autoComplete="off"
              defaultValue={defaults.rate}
              className={FIELD_CONTROL}
            />
          </Field>
          <Field label={labels.rateNote}>
            <input name="rateNote" maxLength={300} autoComplete="off" className={FIELD_CONTROL} />
          </Field>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_PRIMARY}>
          {labels.submit}
        </button>
        <p aria-live="polite" className="text-sm empty:hidden">
          {state.error ? (
            <span className="text-danger">
              {labels.errors[state.error] ?? labels.errors.statusChanged}
            </span>
          ) : state.done ? (
            labels.done
          ) : null}
        </p>
      </div>
    </form>
  );
}
