"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { startTransition, useActionState, useRef, useState, type ChangeEvent } from "react";
import { saveVehicleAction, type VehicleFormState } from "@/app/[locale]/admin/vehicles/actions";
import { FILE_INPUT, shrink } from "@/components/fleet-care/photo-picker";
import { BUTTON_PRIMARY, FIELD_CONTROL, FIELD_PICKER } from "@/components/ui";
import { FormSection, SaveBar } from "@/components/admin/form-section";
import { Field } from "@/components/field";
import { PlateInput } from "@/components/plate-input";
import { useFieldError } from "@/lib/form-errors";
import { VehicleImage } from "@/components/vehicle-image";
import { DEFAULT_SERVICE_INTERVAL_KM } from "@/lib/maintenance";
import { formatCents } from "@/lib/money";
import {
  FUEL_TYPES,
  TRANSMISSIONS,
  VEHICLE_CATEGORIES,
  type VehicleCategory,
} from "@/lib/rental-search";
import { suggestDailyRate } from "@/lib/vehicle-pricing";
import { DateField } from "@/components/date-field";

// Vehicle create / edit form. The Server Action re-validates everything (src/lib/vehicle-form.ts).

const INPUT = FIELD_CONTROL;

/** The field behind each refusal of the Server Action. */
const ERROR_FIELDS = {
  invalidYear: "year",
  invalidPlate: "plate",
  plateTaken: "plate",
  invalidSeats: "seats",
  invalidRate: "dailyRate",
  invalidDeposit: "deposit",
  invalidYoungDeposit: "youngDriverDeposit",
  invalidImage: "photo",
  photoUnavailable: "photo",
  invalidInspectionDate: "technicalInspectionDueOn",
  invalidServiceInterval: "serviceIntervalKm",
  invalidServiceKm: "lastServiceKm",
  invalidExcess: "insuranceExcess",
};

/** Amounts are shown in euros with a comma, the way staff type them. */
const euros = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

export type VehicleFormValues = {
  brand: string;
  model: string;
  year: number;
  showYear?: boolean;
  plate: string;
  category: string;
  fuel: string;
  transmission: string;
  seats: number;
  dailyRateCents: number;
  depositCents: number;
  youngDriverDepositCents: number | null;
  imageUrl: string | null;
  active: boolean;
  technicalInspectionDueOn: Date | null;
  serviceIntervalKm: number;
  lastServiceKm: number | null;
  insurerName: string | null;
  insurancePolicyNumber: string | null;
  insuranceExcessCents: number | null;
};

export function VehicleForm({
  vehicleId = null,
  values,
  thisYear,
}: {
  vehicleId?: string | null;
  values?: VehicleFormValues;
  /** For the suggested rate. */
  thisYear: number;
}) {
  const t = useTranslations("Admin.vehicleForm");
  const tc = useTranslations("Cars");
  const tf = useTranslations("FleetCare");
  const ta = useTranslations("Admin");
  const locale = useLocale();
  const [state, action, pending] = useActionState<VehicleFormState, FormData>(
    saveVehicleAction.bind(null, vehicleId, locale),
    {},
  );
  const format = useFormatter();
  const [category, setCategory] = useState(values?.category ?? "CITY");
  const [year, setYear] = useState(values ? String(values.year) : "");
  const suggestion = /^\d{4}$/.test(year)
    ? suggestDailyRate({ category: category as VehicleCategory, year: Number(year) }, thisYear)
    : null;
  const [preview, setPreview] = useState<string | null>(null);
  const [shrinking, setShrinking] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useFieldError(form, state, ERROR_FIELDS);

  // Shrunk in the browser and put back in the input: the form submits the small version.
  const onPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    const file = el.files?.[0];
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    if (!file) return;
    setShrinking(true);
    try {
      const small = await shrink(file);
      const list = new DataTransfer();
      list.items.add(small);
      el.files = list.files;
      setPreview(URL.createObjectURL(small));
    } catch {
      // Older browsers cannot rewrite the input: the original is sent, the server checks it.
    } finally {
      setShrinking(false);
    }
  };

  return (
    <form
      ref={form}
      // Not <form action>: React would empty every field after a refusal (plate taken…).
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => action(formData));
      }}
      className="space-y-5"
    >
      <FormSection number={1} title={ta("columns.vehicle")}>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8rem]">
          <Field label={t("brand")}>
            <input
              name="brand"
              required
              maxLength={60}
              defaultValue={values?.brand}
              className={INPUT}
            />
          </Field>
          <Field label={t("model")}>
            <input
              name="model"
              required
              maxLength={60}
              defaultValue={values?.model}
              className={INPUT}
            />
          </Field>
          <div className="min-w-0">
            <Field label={t("year")}>
              <input
                name="year"
                inputMode="numeric"
                pattern="[0-9]*"
                required
                defaultValue={values?.year}
                onChange={(e) => setYear(e.currentTarget.value)}
                className={`${INPUT} tabular-nums`}
              />
            </Field>
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="showYear"
                defaultChecked={values?.showYear ?? true}
                className="accent-link size-6 shrink-0"
              />
              {t("showYear")}
            </label>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-[12rem_minmax(0,1fr)_8rem]">
          <Field id="gap-plate" label={t("plate")} hint={t("plateHint")}>
            <PlateInput
              name="plate"
              required
              maxLength={14}
              autoComplete="off"
              defaultValue={values?.plate}
              className={`${INPUT} font-mono uppercase`}
            />
          </Field>
          <Field label={t("category")}>
            <select
              name="category"
              defaultValue={values?.category ?? "CITY"}
              onChange={(e) => setCategory(e.currentTarget.value)}
              className={INPUT}
            >
              {VEHICLE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {tc(`category.${c}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("seats")}>
            <input
              name="seats"
              inputMode="numeric"
              pattern="[0-9]*"
              required
              defaultValue={values?.seats ?? 5}
              className={`${INPUT} tabular-nums`}
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("fuel")}>
            <select name="fuel" defaultValue={values?.fuel ?? "PETROL"} className={INPUT}>
              {FUEL_TYPES.map((f) => (
                <option key={f} value={f}>
                  {tc(`fuel.${f}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("transmission")}>
            <select
              name="transmission"
              defaultValue={values?.transmission ?? "MANUAL"}
              className={INPUT}
            >
              {TRANSMISSIONS.map((g) => (
                <option key={g} value={g}>
                  {tc(`transmission.${g}`)}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </FormSection>
      <FormSection number={2} title={t("pricingSection")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={t("dailyRate")}
            hint={
              suggestion
                ? t("suggestedRate", {
                    price: formatCents(format, suggestion.dailyRateCents),
                    category: tc(`category.${category as VehicleCategory}`),
                    age: suggestion.ageYears,
                  })
                : undefined
            }
          >
            <input
              name="dailyRate"
              inputMode="decimal"
              required
              placeholder="0,00"
              defaultValue={values && euros(values.dailyRateCents)}
              className={`${INPUT} tabular-nums`}
            />
          </Field>
          <Field label={t("deposit")}>
            <input
              name="deposit"
              inputMode="decimal"
              required
              placeholder="0,00"
              defaultValue={values && euros(values.depositCents)}
              className={`${INPUT} tabular-nums`}
            />
          </Field>
        </div>
        <Field
          label={t("youngDriverDeposit")}
          hint={t("youngDriverDepositHint")}
          className="sm:max-w-xs"
        >
          <input
            name="youngDriverDeposit"
            inputMode="decimal"
            placeholder="0,00"
            defaultValue={
              values?.youngDriverDepositCents != null ? euros(values.youngDriverDepositCents) : ""
            }
            className={`${INPUT} tabular-nums`}
          />
        </Field>
      </FormSection>
      <FormSection number={3} title={t("maintenance")}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[15rem_repeat(2,11rem)]">
          <Field
            id="gap-technicalInspection"
            label={t("technicalInspectionDueOn")}
            hint={t("technicalInspectionHint")}
          >
            <DateField
              name="technicalInspectionDueOn"
              className={FIELD_PICKER}
              defaultValue={values?.technicalInspectionDueOn?.toISOString().slice(0, 10)}
            />
          </Field>
          <Field label={t("serviceIntervalKm")}>
            <input
              name="serviceIntervalKm"
              inputMode="numeric"
              pattern="[0-9]*"
              defaultValue={values?.serviceIntervalKm ?? DEFAULT_SERVICE_INTERVAL_KM}
              className={`${INPUT} tabular-nums`}
            />
          </Field>
          <Field id="gap-mileage" label={t("lastServiceKm")} hint={t("lastServiceHint")}>
            <input
              name="lastServiceKm"
              inputMode="numeric"
              pattern="[0-9]*"
              defaultValue={values?.lastServiceKm ?? ""}
              className={`${INPUT} tabular-nums`}
            />
          </Field>
        </div>
      </FormSection>
      <FormSection number={4} title={t("insurance")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("insurerName")}>
            <input
              name="insurerName"
              maxLength={80}
              defaultValue={values?.insurerName ?? ""}
              className={INPUT}
            />
          </Field>
          <Field label={t("insurancePolicyNumber")}>
            <input
              name="insurancePolicyNumber"
              maxLength={40}
              autoComplete="off"
              defaultValue={values?.insurancePolicyNumber ?? ""}
              className={`${INPUT} font-mono`}
            />
          </Field>
          <Field label={t("insuranceExcess")} hint={t("insuranceExcessHint")}>
            <input
              name="insuranceExcess"
              inputMode="decimal"
              placeholder="0,00"
              defaultValue={
                values?.insuranceExcessCents != null ? euros(values.insuranceExcessCents) : ""
              }
              className={`${INPUT} tabular-nums`}
            />
          </Field>
        </div>
      </FormSection>
      <FormSection number={5} title={t("imageUrl")}>
        <div id="gap-photo" className="scroll-mt-24 space-y-3">
          {/* The current photo stays unless a new file or the box below says otherwise. */}
          <input type="hidden" name="imageUrl" value={values?.imageUrl ?? ""} />
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local blob: preview
            <img
              src={preview}
              alt=""
              className="rounded-card aspect-3/2 w-full max-w-xs object-cover"
            />
          ) : (
            values?.imageUrl && (
              <div className="max-w-xs">
                <VehicleImage src={values.imageUrl} sizes="20rem" wide />
              </div>
            )
          )}
          {/* A file input keeps its own look: no frame around the button. */}
          <label className="block min-w-0">
            <span className="sr-only">{t("imageUrl")}</span>
            <input
              type="file"
              name="photo"
              accept="image/jpeg,image/png,image/webp"
              onChange={onPhoto}
              className={FILE_INPUT}
            />
          </label>
          {values?.imageUrl && (
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" name="removePhoto" className="accent-link size-6 shrink-0" />
              {t("removePhoto")}
            </label>
          )}
        </div>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name="active"
            defaultChecked={values?.active ?? true}
            className="accent-link mt-0.5 size-6 shrink-0"
          />
          <span>
            {t("active")}
            <span className="text-muted block text-sm">{t("activeHint")}</span>
          </span>
        </label>
      </FormSection>
      <SaveBar>
        <button
          type="submit"
          disabled={pending || shrinking}
          aria-busy={pending || shrinking}
          className={BUTTON_PRIMARY}
        >
          {pending
            ? t("saving")
            : shrinking
              ? tf("preparingPhotos")
              : t(vehicleId ? "save" : "create")}
        </button>
        <p aria-live="polite" className="text-danger text-sm">
          {state.error && t(`errors.${state.error}`)}
        </p>
      </SaveBar>
    </form>
  );
}
