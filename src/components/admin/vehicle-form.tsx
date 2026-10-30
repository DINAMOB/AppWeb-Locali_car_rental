"use client";

import { useLocale, useTranslations } from "next-intl";
import { startTransition, useActionState, type ReactNode } from "react";
import { saveVehicleAction, type VehicleFormState } from "@/app/[locale]/admin/vehicles/actions";
import { BUTTON_PRIMARY, LABEL } from "@/components/ui";
import { FUEL_TYPES, TRANSMISSIONS, VEHICLE_CATEGORIES } from "@/lib/rental-search";

// Vehicle create / edit form. The Server Action re-validates everything (src/lib/vehicle-form.ts).

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className={`${LABEL} text-muted mb-1 block`}>{label}</span>
      {children}
      {hint && <span className="text-muted mt-1 block text-xs">{hint}</span>}
    </label>
  );
}

/** Amounts are shown in euros with a comma, the way staff type them. */
const euros = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

export type VehicleFormValues = {
  brand: string;
  model: string;
  year: number;
  plate: string;
  category: string;
  fuel: string;
  transmission: string;
  seats: number;
  dailyRateCents: number;
  depositCents: number;
  imageUrl: string | null;
  active: boolean;
};

export function VehicleForm({
  vehicleId = null,
  values,
}: {
  vehicleId?: string | null;
  values?: VehicleFormValues;
}) {
  const t = useTranslations("Admin.vehicleForm");
  const tc = useTranslations("Cars");
  const locale = useLocale();
  const [state, action, pending] = useActionState<VehicleFormState, FormData>(
    saveVehicleAction.bind(null, vehicleId, locale),
    {},
  );

  return (
    <form
      // Not <form action>: React would empty every field after a refusal (plate taken…).
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => action(formData));
      }}
      className="bg-surface rounded-card space-y-4 p-4 sm:p-6"
    >
      <div className="grid gap-4 sm:grid-cols-3">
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
        <Field label={t("year")}>
          <input
            name="year"
            inputMode="numeric"
            pattern="[0-9]*"
            required
            defaultValue={values?.year}
            className={`${INPUT} tabular-nums`}
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("plate")} hint={t("plateHint")}>
          <input
            name="plate"
            required
            maxLength={14}
            autoComplete="off"
            defaultValue={values?.plate}
            className={`${INPUT} font-mono uppercase`}
          />
        </Field>
        <Field label={t("category")}>
          <select name="category" defaultValue={values?.category ?? "CITY"} className={INPUT}>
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
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("dailyRate")}>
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
      <Field label={t("imageUrl")} hint={t("imageUrlHint")}>
        <input
          name="imageUrl"
          placeholder="/vehicles/clio.jpg"
          defaultValue={values?.imageUrl ?? ""}
          className={`${INPUT} font-mono`}
        />
      </Field>
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          name="active"
          defaultChecked={values?.active ?? true}
          className="accent-link mt-0.5 size-5"
        />
        <span>
          {t("active")}
          <span className="text-muted block text-sm">{t("activeHint")}</span>
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={BUTTON_PRIMARY}>
          {pending ? t("saving") : t(vehicleId ? "save" : "create")}
        </button>
        <p aria-live="polite" className="text-danger text-sm">
          {state.error && t(`errors.${state.error}`)}
        </p>
      </div>
    </form>
  );
}
