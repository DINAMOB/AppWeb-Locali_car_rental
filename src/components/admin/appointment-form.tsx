"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef } from "react";
import {
  createAppointmentAction,
  type AppointmentState,
} from "@/app/[locale]/admin/vehicles/[id]/actions";
import { BUTTON_PRIMARY, FIELD_CONTROL, FIELD_PICKER, LABEL } from "@/components/ui";
import { Field } from "@/components/field";
import { useFieldError } from "@/lib/form-errors";
import { APPOINTMENT_KINDS } from "@/lib/appointments";
import { DateField } from "@/components/date-field";

// New vehicle appointment (technical inspection, insurance, garage…). The Server Action
// re-checks everything and refuses a slot already booked by a customer.

const INPUT = FIELD_CONTROL;
const ERROR_FIELDS = { invalidDates: "endDate" };

export function AppointmentForm({
  vehicleId,
  today,
  onSaved,
}: {
  vehicleId: string;
  today: string;
  /** Called once the appointment is saved (the dialog closes). */
  onSaved?: () => void;
}) {
  const t = useTranslations("Appointments");
  const [state, action, pending] = useActionState<AppointmentState, FormData>(
    createAppointmentAction.bind(null, vehicleId),
    {},
  );
  const form = useRef<HTMLFormElement>(null);
  useFieldError(form, state, ERROR_FIELDS);
  // Emptied only once saved: a refused slot keeps what staff typed.
  useEffect(() => {
    if (!state.saved) return;
    form.current?.reset();
    onSaved?.();
  }, [state, onSaved]);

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
        <select name="kind" defaultValue="TECHNICAL_INSPECTION" className={INPUT}>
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
          <DateField name="startDate" required min={today} className={FIELD_PICKER} />
        </Field>
        <Field label={t("time")}>
          <input type="time" name="startTime" required defaultValue="08:00" className={INPUT} />
        </Field>
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-[minmax(0,15rem)_minmax(0,9rem)]">
        <legend className={`${LABEL} mb-2`}>{t("end")}</legend>
        <Field label={t("date")}>
          <DateField
            name="endDate"
            required
            min={today}
            after="startDate"
            className={FIELD_PICKER}
          />
        </Field>
        <Field label={t("time")}>
          <input type="time" name="endTime" required defaultValue="18:00" className={INPUT} />
        </Field>
      </fieldset>
      <Field label={t("notes")}>
        <textarea name="notes" rows={2} maxLength={500} className={INPUT} />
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
