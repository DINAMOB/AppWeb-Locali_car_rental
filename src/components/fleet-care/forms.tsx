"use client";

import { useTranslations } from "next-intl";
import {
  startTransition,
  useActionState,
  useEffect,
  useId,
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
import { BUTTON_PRIMARY, FIELD_CONTROL, FIELD_PICKER, LABEL } from "@/components/ui";
import { Field } from "@/components/field";
import { useFieldError } from "@/lib/form-errors";
import { DAMAGE_SEVERITIES, FUEL_EIGHTHS_MAX, type InspectionKind } from "@/lib/fleet-care";
import { CAR_PARTS, type CarPart } from "@/lib/damage-plan";
import { DamagePlan } from "./damage-plan";
import { MAX_INSPECTION_PHOTOS } from "@/lib/uploads";
import { PhotoPicker } from "./photo-picker";
import { DateField } from "@/components/date-field";

// Staff forms of the vehicle file. Server Actions re-check everything (admin role, values,
// photos); the browser side only shrinks photos and shows the outcome.

const INPUT = FIELD_CONTROL;

/** The field behind each refusal of the actions (absent from a form: nothing happens). */
const ERROR_FIELDS = {
  invalidMileage: "mileageKm",
  mileageBelowPickup: "mileageKm",
  invalidCost: "cost",
  damagePlaceMissing: "part",
};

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
  useFieldError(form, state, ERROR_FIELDS);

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
export function InspectionForm({
  bookingId,
  kind,
  plannedEnd,
  afterReturnChoices = [],
  afterReturnDefault = "",
}: {
  bookingId: string;
  kind: InspectionKind;
  /** Return before the planned end (D36): that end, formatted. */
  plannedEnd?: string;
  /** Return only: the states the car may be left in, "" (available) first (D53). */
  afterReturnChoices?: { value: string; label: string }[];
  /** Return only: the hold staff set during the rental (HS, garage…), kept unless changed. */
  afterReturnDefault?: string;
}) {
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
      {/* A typo at handover must never stop the car from coming back: staff says so. */}
      {kind === "RETURN" && state.error === "mileageBelowPickup" && (
        <label className="border-danger flex items-start gap-3 border-l-4 py-2 pl-4 text-sm">
          <input type="checkbox" name="pickupMileageWrong" className="mt-0.5 size-5 shrink-0" />
          <span>{t("pickupMileageWrong")}</span>
        </label>
      )}
      {plannedEnd && (
        <div className="border-accent space-y-2 border-l-4 py-2 pl-4 text-sm">
          <p className="font-medium">{t("earlyReturn", { date: plannedEnd })}</p>
          <label className="flex items-start gap-3">
            <input type="checkbox" name="repriceEarly" className="mt-0.5 size-5 shrink-0" />
            <span>{t("repriceEarly")}</span>
          </label>
        </div>
      )}
      {/* State after the return (D53): available by default, or the hold set during the rental;
          staff holds the car back when needed. */}
      {kind === "RETURN" && afterReturnChoices.length > 0 && (
        <div id="after-return">
          <Field label={t("afterReturn")}>
            <select name="afterReturn" defaultValue={afterReturnDefault} className={INPUT}>
              {afterReturnChoices.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <p className="text-muted mt-1 text-sm">{t("afterReturnHint")}</p>
        </div>
      )}
      {kind === "RETURN" && <p className="text-sm">{t("returnCloses")}</p>}
    </FleetCareForm>
  );
}

/**
 * Part of the car: a tap on the plan picks the part and the spot, the list does the same
 * without a spot (keyboard, screen readers, the interior). Emptied with the form once saved.
 */
function PartPicker() {
  const t = useTranslations("FleetCare");
  const [part, setPart] = useState<CarPart | "">("");
  const [spot, setSpot] = useState<[number, number] | null>(null);
  const anchor = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    const form = anchor.current?.form;
    if (!form) return;
    const clear = () => {
      setPart("");
      setSpot(null);
    };
    form.addEventListener("reset", clear);
    return () => form.removeEventListener("reset", clear);
  }, []);

  return (
    <div className="grid gap-4 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] sm:items-start">
      <figure className="mx-auto w-full max-w-56 space-y-2">
        <DamagePlan
          label={t("planLabel")}
          active={part || null}
          marks={spot ? [{ x: spot[0], y: spot[1] }] : []}
          onPick={(p, x, y) => {
            setPart(p);
            setSpot([x, y]);
          }}
        />
        <figcaption className="text-muted text-center text-xs">{t("planCaption")}</figcaption>
      </figure>
      <div className="space-y-2">
        <p className="text-sm">{t("planHint")}</p>
        <Field label={t("part")}>
          <select
            ref={anchor}
            name="part"
            value={part}
            onChange={(e) => {
              setPart(e.target.value as CarPart | "");
              setSpot(null);
            }}
            className={INPUT}
          >
            <option value="">{t("partNone")}</option>
            {CAR_PARTS.map((p) => (
              <option key={p} value={p}>
                {t(`parts.${p}`)}
              </option>
            ))}
          </select>
        </Field>
        <input type="hidden" name="markX" value={spot?.[0] ?? ""} />
        <input type="hidden" name="markY" value={spot?.[1] ?? ""} />
      </div>
    </div>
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
      <PartPicker />
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <Field label={t("locationDetail")}>
          <input
            name="location"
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
  garages,
}: {
  vehicleId: string;
  openDamages: { id: string; label: string }[];
  /** YYYY-MM-DD in agency time, computed by the page. */
  today: string;
  /** Garages already typed (listKnownGarages): suggested, any other name allowed. */
  garages: string[];
}) {
  const garageList = useId();
  const t = useTranslations("FleetCare");
  const [state, action, pending] = useActionState<FleetCareState, FormData>(
    logRepairAction.bind(null, vehicleId),
    {},
  );
  return (
    <FleetCareForm action={action} state={state} pending={pending} submit={t("saveRepair")}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("performedOn")}>
          <DateField
            name="performedOn"
            required
            defaultValue={today}
            max={today}
            className={FIELD_PICKER}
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
          <input
            name="garage"
            maxLength={120}
            list={garageList}
            autoComplete="off"
            className={INPUT}
          />
          <datalist id={garageList}>
            {garages.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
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
                className="accent-link mt-0.5 size-6 shrink-0"
              />
              <span>{d.label}</span>
            </label>
          ))}
        </fieldset>
      )}
    </FleetCareForm>
  );
}
