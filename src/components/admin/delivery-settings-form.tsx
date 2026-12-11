"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Field } from "@/components/field";
import { BUTTON_PRIMARY, FIELD_CONTROL } from "@/components/ui";

const INPUT = `${FIELD_CONTROL} tabular-nums`;

type State = { error?: "invalid"; saved?: boolean };

/** Rate per kilometre and flat fee per trip of the agency's deliveries (D38). */
export function DeliverySettingsForm({
  action,
  values,
  example,
}: {
  action: (prev: State, formData: FormData) => Promise<State>;
  values: { ratePerKm: string; flatFee: string };
  /** A worked example with the prices in force, shown above the button. */
  example: string;
}) {
  const t = useTranslations("Delivery");
  const [state, run, pending] = useActionState(action, {});
  return (
    <form
      action={run}
      className="bg-background rounded-card shadow-card max-w-2xl space-y-4 border p-4 sm:p-6"
    >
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
