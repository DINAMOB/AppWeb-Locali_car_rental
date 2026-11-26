"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";
import {
  createAppointmentAction,
  type AppointmentState,
} from "@/app/[locale]/admin/vehicles/[id]/actions";
import { BUTTON_PRIMARY, LABEL } from "@/components/ui";
import { APPOINTMENT_KINDS } from "@/lib/appointments";
import { DateField } from "@/components/date-field";

// New vehicle appointment (technical inspection, insurance, garage…). The Server Action
// re-checks everything and refuses a slot already booked by a customer.

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className={`${LABEL} text-muted mb-1 block`}>{label}</span>
      {children}
    </label>
  );
}

export function AppointmentForm({ vehicleId, today }: { vehicleId: string; today: string }) {
  const t = useTranslations("Appointments");
  const [state, action, pending] = useActionState<AppointmentState, FormData>(
    createAppointmentAction.bind(null, vehicleId),
    {},
  );
  const form = useRef<HTMLFormElement>(null);
  // Emptied only once saved: a refused slot keeps what staff typed.
  useEffect(() => {
    if (state.saved) form.current?.reset();
  }, [state]);

  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => action(formData));
      }}
      className="bg-surface rounded-card space-y-4 p-4 sm:p-6"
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
          <DateField name="startDate" required min={today} />
        </Field>
        <Field label={t("time")}>
          <input type="time" name="startTime" required defaultValue="08:00" className={INPUT} />
        </Field>
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-[minmax(0,15rem)_minmax(0,9rem)]">
        <legend className={`${LABEL} mb-2`}>{t("end")}</legend>
        <Field label={t("date")}>
          <DateField name="endDate" required min={today} />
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
