"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Field } from "@/components/field";
import { BUTTON_PRIMARY, FIELD_CONTROL, SUBSECTION_TITLE } from "@/components/ui";

const INPUT = `${FIELD_CONTROL} tabular-nums`;

type State = { error?: "invalid"; saved?: boolean };
type Values = { graceMinutes: string; lateHour: string; fuelEighth: string; fuelService: string };

/** The owner's return fee scale (D59). An empty amount turns that fee off. */
export function ReturnFeesForm({
  action,
  values,
}: {
  action: (prev: State, formData: FormData) => Promise<State>;
  values: Values;
}) {
  const t = useTranslations("Admin.returnCharges.settings");
  const [state, run, pending] = useActionState(action, {});
  const amount = (name: keyof Values) => (
    <Field label={t(name)} hint={t(`${name}Hint`)}>
      <input
        name={name}
        inputMode={name === "graceMinutes" ? "numeric" : "decimal"}
        autoComplete="off"
        defaultValue={values[name]}
        aria-invalid={state.error ? true : undefined}
        className={INPUT}
      />
    </Field>
  );
  return (
    <form
      action={run}
      className="bg-background rounded-card shadow-card max-w-2xl space-y-5 border p-4 sm:p-6"
    >
      <fieldset className="space-y-3">
        <legend className={SUBSECTION_TITLE}>{t("lateTitle")}</legend>
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {amount("graceMinutes")}
          {amount("lateHour")}
        </div>
      </fieldset>
      <fieldset className="space-y-3">
        <legend className={SUBSECTION_TITLE}>{t("fuelTitle")}</legend>
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {amount("fuelEighth")}
          {amount("fuelService")}
        </div>
      </fieldset>
      <p className="bg-surface rounded-control px-3 py-2 text-sm">{t("rule")}</p>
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
