"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import {
  createAppointmentAction,
  updateAppointmentAction,
  type AppointmentState,
} from "@/app/[locale]/admin/vehicles/[id]/actions";
import { BUTTON_PRIMARY, FIELD_CONTROL, FIELD_PICKER, LABEL } from "@/components/ui";
import { Field } from "@/components/field";
import { useFieldError } from "@/lib/form-errors";
import { APPOINTMENT_KINDS } from "@/lib/appointments";
import { DateField } from "@/components/date-field";

// New vehicle appointment (technical inspection, insurance, garage…), or one changed (its
// values given). The Server Action re-checks everything and refuses a slot already booked by
// a customer.

/** An appointment to change, its dates and times at the agency (YYYY-MM-DD, HH:MM). */
export type AppointmentValues = {
  id: string;
  kind: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  /** No known end: endDate is empty. */
  openEnd: boolean;
  notes: string | null;
};

const INPUT = FIELD_CONTROL;
const ERROR_FIELDS = { invalidDates: "endDate" };

export function AppointmentForm({
  vehicleId,
  today,
  onSaved,
  values,
}: {
  vehicleId: string;
  today: string;
  /** Changing this appointment: past dates allowed (shortening one already started). */
  values?: AppointmentValues;
  /** Called once the appointment is saved (the dialog closes). */
  onSaved?: () => void;
}) {
  const t = useTranslations("Appointments");
  const [state, action, pending] = useActionState<AppointmentState, FormData>(
    values
      ? updateAppointmentAction.bind(null, values.id)
      : createAppointmentAction.bind(null, vehicleId),
    {},
  );
  const [openEnd, setOpenEnd] = useState(values?.openEnd ?? false);
  const form = useRef<HTMLFormElement>(null);
  useFieldError(form, state, ERROR_FIELDS);
  // Emptied only once saved: a refused slot keeps what staff typed.
  useEffect(() => {
    if (!state.saved) return;
    if (!values) form.current?.reset();
    onSaved?.();
  }, [state, onSaved, values]);
  // The checkbox follows the form when it is emptied after saving.
  useEffect(() => {
    const el = form.current;
    const onReset = () => setOpenEnd(values?.openEnd ?? false);
    el?.addEventListener("reset", onReset);
    return () => el?.removeEventListener("reset", onReset);
  }, [values]);

  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => action(formData));
      }}
      className="space-y-4"
    >
      <Field label={t("kindLabel")}>
        <select name="kind" defaultValue={values?.kind ?? "TECHNICAL_INSPECTION"} className={INPUT}>
          {APPOINTMENT_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`kind.${k}`)}
            </option>
          ))}
        </select>
      </Field>
      <fieldset className="grid gap-4 sm:grid-cols-[minmax(0,15rem)_minmax(0,9rem)]">
        <legend className={`${LABEL} mb-2`}>{t("start")}</legend>
        <Field label={t("date")}>
          <DateField
            name="startDate"
            required
            min={values ? undefined : today}
            defaultValue={values?.startDate}
            className={FIELD_PICKER}
          />
        </Field>
        <Field label={t("time")}>
          <input
            type="time"
            name="startTime"
            required
            defaultValue={values?.startTime ?? "08:00"}
            className={INPUT}
          />
        </Field>
      </fieldset>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="openEnd"
          checked={openEnd}
          onChange={(e) => setOpenEnd(e.target.checked)}
          className="accent-link size-6 shrink-0"
        />
        {t("openEnd")}
      </label>
      {!openEnd && (
        <fieldset className="grid gap-4 sm:grid-cols-[minmax(0,15rem)_minmax(0,9rem)]">
          <legend className={`${LABEL} mb-2`}>{t("end")}</legend>
          <Field label={t("date")}>
            <DateField
              name="endDate"
              required
              min={values ? undefined : today}
              after="startDate"
              defaultValue={values?.endDate}
              className={FIELD_PICKER}
            />
          </Field>
          <Field label={t("time")}>
            <input
              type="time"
              name="endTime"
              required
              defaultValue={values?.endTime ?? "18:00"}
              className={INPUT}
            />
          </Field>
        </fieldset>
      )}
      <Field label={t("notes")}>
        <textarea
          name="notes"
          rows={2}
          maxLength={500}
          defaultValue={values?.notes ?? ""}
          className={INPUT}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={BUTTON_PRIMARY}>
          {pending ? t("saving") : t("save")}
        </button>
        <p aria-live="polite" className="text-sm">
          {state.error ? (
            <span className="text-danger">
              {t(`errors.${state.error}`, { references: state.references?.join(", ") ?? "" })}
            </span>
          ) : state.saved ? (
            t("saved")
          ) : null}
        </p>
      </div>
    </form>
  );
}
