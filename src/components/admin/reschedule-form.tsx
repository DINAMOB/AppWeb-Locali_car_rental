"use client";

import { startTransition, useActionState } from "react";
import { DateField } from "@/components/date-field";
import { BUTTON_PRIMARY, LABEL } from "@/components/ui";
import { TIME_SLOTS } from "@/lib/rental-search";

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

export type RescheduleFormState = { error?: string; done?: boolean };

type Labels = {
  departure: string;
  return: string;
  date: string;
  time: string;
  submit: string;
  confirm: string;
  done: string;
  errors: Record<string, string>;
};

/**
 * New departure and return of a booking (D36), in agency time, typed at the counter. Texts come
 * translated; the Server Action re-checks everything and reprices.
 */
export function RescheduleForm({
  action,
  defaults,
  labels,
}: {
  action: (prev: RescheduleFormState, formData: FormData) => Promise<RescheduleFormState>;
  defaults: { start: { date: string; time: string }; end: { date: string; time: string } };
  labels: Labels;
}) {
  const [state, run, pending] = useActionState(action, {});
  const slots = (time: string) => (TIME_SLOTS.includes(time) ? TIME_SLOTS : [...TIME_SLOTS, time]);
  const moment = (name: "start" | "end", legend: string, value: { date: string; time: string }) => (
    <fieldset className="flex flex-wrap items-end gap-3">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <label className="min-w-40">
        <span className={`${LABEL} text-muted mb-1 block`}>{labels.date}</span>
        <DateField name={`${name}Date`} required defaultValue={value.date} />
      </label>
      <label className="w-28">
        <span className={`${LABEL} text-muted mb-1 block`}>{labels.time}</span>
        <select name={`${name}Time`} defaultValue={value.time} className={INPUT}>
          {slots(value.time).map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  );
  return (
    <form
      // Not <form action>: React would empty the dates typed after a refusal.
      onSubmit={(e) => {
        e.preventDefault();
        if (!window.confirm(labels.confirm)) return;
        const formData = new FormData(e.currentTarget);
        startTransition(() => run(formData));
      }}
      className="space-y-4"
    >
      {moment("start", labels.departure, defaults.start)}
      {moment("end", labels.return, defaults.end)}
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
