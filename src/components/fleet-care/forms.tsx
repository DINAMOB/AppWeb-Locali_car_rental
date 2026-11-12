"use client";

import { useTranslations } from "next-intl";
import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  logRepairAction,
  recordInspectionAction,
  reportDamageAction,
  type FleetCareState,
} from "@/app/[locale]/admin/vehicles/[id]/actions";
import { BUTTON_PRIMARY, LABEL } from "@/components/ui";
import { DAMAGE_SEVERITIES, FUEL_EIGHTHS_MAX, type InspectionKind } from "@/lib/fleet-care";
import { MAX_INSPECTION_PHOTOS } from "@/lib/uploads";
import { PhotoPicker } from "./photo-picker";

// Staff forms of the vehicle file. Server Actions re-check everything (admin role, values,
// photos); the browser side only shrinks photos and shows the outcome.

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className={`${LABEL} text-muted mb-1 block`}>{label}</span>
      {children}
    </label>
  );
}

/** Shared frame: fields, photos, submit button and the outcome message. */
function FleetCareForm({
  action,
  state,
  pending,
  submit,
  confirm,
  children,
}: {
  action: (formData: FormData) => void;
  state: FleetCareState;
  pending: boolean;
  submit: string;
  /** Question asked before saving, when the save has effects that cannot be undone. */
  confirm?: string;
  children: ReactNode;
}) {
  const t = useTranslations("FleetCare");
  const [shrinking, setShrinking] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  // Cleared only once saved. With <form action>, React empties the form after every
  // submission, refused ones included: staff would retype everything after a bad photo.
  useEffect(() => {
    if (state.saved) form.current?.reset();
  }, [state]);

  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const formData = new FormData(e.currentTarget);
        startTransition(() => action(formData));
      }}
      className="bg-surface rounded-card space-y-4 p-4 sm:p-6"
    >
      {children}
      <PhotoPicker onBusy={setShrinking} />
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={pending || shrinking}
          aria-busy={pending || shrinking}
          className={BUTTON_PRIMARY}
        >
          {pending ? t("saving") : shrinking ? t("preparingPhotos") : submit}
        </button>
        <p aria-live="polite" className="text-sm">
          {state.error ? (
            <span className="text-danger">
              {t(`errors.${state.error}`, { max: MAX_INSPECTION_PHOTOS })}
            </span>
          ) : state.saved ? (
            t("saved")
          ) : null}
        </p>
      </div>
    </form>
  );
}

/** Handover or return report of one booking. */
export function InspectionForm({ bookingId, kind }: { bookingId: string; kind: InspectionKind }) {
  const t = useTranslations("FleetCare");
  const [state, action, pending] = useActionState<FleetCareState, FormData>(
    recordInspectionAction.bind(null, bookingId, kind),
    {},
  );
  return (
    <FleetCareForm
      action={action}
      state={state}
      pending={pending}
      submit={t(kind === "PICKUP" ? "savePickup" : "saveReturn")}
      // The return closes the rental and takes the car out of service until staff puts it back.
      confirm={kind === "RETURN" ? t("returnConfirm") : undefined}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("mileage")}>
          <input
            name="mileageKm"
            inputMode="numeric"
            pattern="[0-9]*"
            required
            autoComplete="off"
            className={`${INPUT} tabular-nums`}
          />
        </Field>
        <Field label={t("fuel")}>
          <select name="fuelEighths" defaultValue={FUEL_EIGHTHS_MAX} className={INPUT}>
            {Array.from({ length: FUEL_EIGHTHS_MAX + 1 }, (_, n) => FUEL_EIGHTHS_MAX - n).map(
              (n) => (
                <option key={n} value={n}>
                  {t("fuelLevel", { n, max: FUEL_EIGHTHS_MAX })}
                </option>
              ),
            )}
          </select>
        </Field>
      </div>
      <Field label={t("notes")}>
        <textarea name="notes" rows={3} maxLength={2000} className={INPUT} />
      </Field>
      {kind === "PICKUP" && (
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="licenseChecked"
            required
            className="accent-link mt-0.5 size-5 shrink-0"
          />
          <span>{t("licenseChecked")}</span>
        </label>
      )}
      {kind === "RETURN" && <p className="text-sm">{t("returnCloses")}</p>}
    </FleetCareForm>
  );
}

/** New damage on a vehicle; `inspectionId` when found during a condition report. */
export function DamageForm({
  vehicleId,
  inspectionId = null,
}: {
  vehicleId: string;
  inspectionId?: string | null;
}) {
  const t = useTranslations("FleetCare");
  const [state, action, pending] = useActionState<FleetCareState, FormData>(
    reportDamageAction.bind(null, vehicleId, inspectionId),
    {},
  );
  return (
    <FleetCareForm action={action} state={state} pending={pending} submit={t("saveDamage")}>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <Field label={t("location")}>
          <input
            name="location"
            required
            maxLength={120}
            placeholder={t("locationExample")}
            className={INPUT}
          />
        </Field>
        <Field label={t("severityLabel")}>
          <select name="severity" defaultValue="MINOR" className={INPUT}>
            {DAMAGE_SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {t(`severity.${s}`)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label={t("description")}>
        <textarea name="description" rows={3} required maxLength={2000} className={INPUT} />
      </Field>
    </FleetCareForm>
  );
}

/** Work done on a vehicle, with the open damage it fixed. */
export function RepairForm({
  vehicleId,
  openDamages,
  today,
}: {
  vehicleId: string;
  openDamages: { id: string; label: string }[];
  /** YYYY-MM-DD in agency time, computed by the page. */
  today: string;
}) {
  const t = useTranslations("FleetCare");
  const [state, action, pending] = useActionState<FleetCareState, FormData>(
    logRepairAction.bind(null, vehicleId),
    {},
  );
  return (
    <FleetCareForm action={action} state={state} pending={pending} submit={t("saveRepair")}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("performedOn")}>
          <input
            type="date"
            name="performedOn"
            required
            defaultValue={today}
            max={today}
            className={INPUT}
          />
        </Field>
        <Field label={t("cost")}>
          <input
            name="cost"
            inputMode="decimal"
            placeholder="0,00"
            className={`${INPUT} tabular-nums`}
          />
        </Field>
        <Field label={t("mileageOptional")}>
          <input
            name="mileageKm"
            inputMode="numeric"
            pattern="[0-9]*"
            className={`${INPUT} tabular-nums`}
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Field label={t("work")}>
          <textarea name="description" rows={3} required maxLength={2000} className={INPUT} />
        </Field>
        <Field label={t("garage")}>
          <input name="garage" maxLength={120} className={INPUT} />
        </Field>
      </div>
      {openDamages.length > 0 && (
        <fieldset className="space-y-2">
          <legend className={`${LABEL} text-muted mb-1`}>{t("fixedDamages")}</legend>
          {openDamages.map((d) => (
            <label key={d.id} className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                name="damageIds"
                value={d.id}
                className="accent-link mt-0.5 size-5"
              />
              <span>{d.label}</span>
            </label>
          ))}
        </fieldset>
      )}
    </FleetCareForm>
  );
}
