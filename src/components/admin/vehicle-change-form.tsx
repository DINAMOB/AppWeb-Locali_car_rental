"use client";

import { startTransition, useActionState } from "react";
import { Field } from "@/components/field";
import { BUTTON_PRIMARY, FIELD_CONTROL } from "@/components/ui";

export type VehicleChangeFormState = { error?: string; done?: boolean };

/**
 * Another car for the booking before the keys go out (owner request). The agency picks a free car
 * and chooses the price: kept as agreed by default, or the new car's rate (box). Texts come
 * translated; the Server Action re-checks everything under lock.
 */
export function VehicleChangeForm({
  action,
  vehicles,
  canReprice,
  labels,
}: {
  action: (prev: VehicleChangeFormState, formData: FormData) => Promise<VehicleChangeFormState>;
  /** Free cars on the booking's period, with their rate already formatted. */
  vehicles: { id: string; label: string }[];
  /** False for a courtesy car: the partner rate stays. */
  canReprice: boolean;
  labels: {
    vehicle: string;
    none: string;
    reprice: string;
    repriceHint: string;
    submit: string;
    confirm: string;
    done: string;
    errors: Record<string, string>;
  };
}) {
  const [state, run, pending] = useActionState(action, {});
  if (vehicles.length === 0) return <p className="text-muted">{labels.none}</p>;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!window.confirm(labels.confirm)) return;
        const formData = new FormData(e.currentTarget);
        startTransition(() => run(formData));
      }}
      className="space-y-4"
    >
      <Field label={labels.vehicle} className="max-w-xl">
        <select name="vehicleId" required defaultValue="" className={FIELD_CONTROL}>
          <option value="" disabled />
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label}
            </option>
          ))}
        </select>
      </Field>
      {canReprice && (
        <label className="flex max-w-xl items-start gap-3">
          <input
            type="checkbox"
            name="reprice"
            value="1"
            aria-describedby="reprice-hint"
            className="mt-1 size-5 shrink-0"
          />
          <span>
            {labels.reprice}
            <span id="reprice-hint" className="text-muted block text-sm">
              {labels.repriceHint}
            </span>
          </span>
        </label>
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
