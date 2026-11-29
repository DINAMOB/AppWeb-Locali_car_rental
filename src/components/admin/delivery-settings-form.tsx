"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { BUTTON_PRIMARY, LABEL } from "@/components/ui";

const INPUT =
  "rounded-control border-field bg-field-background w-full max-w-40 border px-3 py-2 tabular-nums";

type State = { error?: "invalid"; saved?: boolean };

/** Rate per kilometre and flat fee per trip of the agency's deliveries (D38). */
export function DeliverySettingsForm({
  action,
  values,
}: {
  action: (prev: State, formData: FormData) => Promise<State>;
  values: { ratePerKm: string; flatFee: string };
}) {
  const t = useTranslations("Delivery");
  const [state, run, pending] = useActionState(action, {});
  return (
    <form action={run} className="bg-surface rounded-card max-w-2xl space-y-4 p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={`${LABEL} text-muted mb-1 block`}>{t("ratePerKm")}</span>
          <input
            name="ratePerKm"
            required
            inputMode="decimal"
            defaultValue={values.ratePerKm}
            className={INPUT}
          />
          <span className="text-muted mt-1 block text-xs">{t("ratePerKmHint")}</span>
        </label>
        <label className="block">
          <span className={`${LABEL} text-muted mb-1 block`}>{t("flatFee")}</span>
          <input
            name="flatFee"
            required
            inputMode="decimal"
            defaultValue={values.flatFee}
            className={INPUT}
          />
          <span className="text-muted mt-1 block text-xs">{t("flatFeeHint")}</span>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={BUTTON_PRIMARY}>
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
