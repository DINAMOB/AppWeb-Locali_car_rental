"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Field } from "@/components/field";
import { BUTTON_PRIMARY, FIELD_CONTROL } from "@/components/ui";

const INPUT = `${FIELD_CONTROL} tabular-nums`;

type State = { error?: "invalid"; saved?: boolean };

/** Rate per kilometre and flat fee per trip of the agency's deliveries (D38), by day and at night. */
export function DeliverySettingsForm({
  action,
  values,
  example,
  nightExample,
}: {
  action: (prev: State, formData: FormData) => Promise<State>;
  values: { ratePerKm: string; flatFee: string; nightRatePerKm: string; nightFlatFee: string };
  /** A worked example with the prices in force, shown above the button. */
  example: string;
  nightExample: string;
}) {
  const t = useTranslations("Delivery");
  const [state, run, pending] = useActionState(action, {});
  return (
    <form
      action={run}
      className="bg-background rounded-card shadow-card max-w-2xl space-y-4 border p-4 sm:p-6"
    >
      <fieldset className="space-y-3">
        <legend className="mb-2 font-semibold">{t("day")}</legend>
        {/* Two short amounts: side by side, even on a phone; each hint under its own field. */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <Field label={t("ratePerKm")} hint={t("ratePerKmHint")}>
            <input
              name="ratePerKm"
              required
              inputMode="decimal"
              defaultValue={values.ratePerKm}
              className={INPUT}
            />
          </Field>
          <Field label={t("flatFee")} hint={t("flatFeeHint")}>
            <input
              name="flatFee"
              required
              inputMode="decimal"
              defaultValue={values.flatFee}
              className={INPUT}
            />
          </Field>
        </div>
        <p className="bg-surface rounded-control px-3 py-2 text-sm">{example}</p>
      </fieldset>
      <fieldset className="space-y-3 border-t pt-4">
        <legend className="mb-2 font-semibold">{t("night")}</legend>
        <p className="text-muted text-sm">{t("nightHint")}</p>
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <Field label={t("ratePerKm")}>
            <input
              name="nightRatePerKm"
              required
              inputMode="decimal"
              defaultValue={values.nightRatePerKm}
              className={INPUT}
            />
          </Field>
          <Field label={t("flatFee")}>
            <input
              name="nightFlatFee"
              required
              inputMode="decimal"
              defaultValue={values.nightFlatFee}
              className={INPUT}
            />
          </Field>
        </div>
        <p className="bg-surface rounded-control px-3 py-2 text-sm">{nightExample}</p>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={`${BUTTON_PRIMARY} max-sm:w-full`}>
          {t("save")}
        </button>
        {state.error && (
          <span role="alert" className="text-danger text-sm">
            {t("invalid")}
          </span>
        )}
        {state.saved && !pending && (
          <span role="status" className="text-sm font-medium">
            {t("saved")}
          </span>
        )}
      </div>
    </form>
  );
}
