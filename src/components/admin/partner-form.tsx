"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useRef } from "react";
import { AddressField } from "@/components/address-field";
import { Field } from "@/components/field";
import { BUTTON_PRIMARY, FIELD_CONTROL } from "@/components/ui";
import { useFieldError } from "@/lib/form-errors";
import type { ServicePartnerState } from "@/app/[locale]/admin/partner/actions";

/** The after-sales partner (D34). The Server Action re-checks the right and every field. */
export function PartnerForm({
  action,
  values,
}: {
  action: (prev: ServicePartnerState, formData: FormData) => Promise<ServicePartnerState>;
  values: {
    companyName: string;
    address: string;
    vatNumber: string;
    billingEmail: string;
    dailyRate: string;
  };
}) {
  const t = useTranslations("Partner");
  const [state, run, pending] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null);
  useFieldError(form, state, {
    invalidName: "companyName",
    invalidEmail: "billingEmail",
    invalidRate: "dailyRate",
  });
  const field = (name: keyof typeof values, opts: { required?: boolean; type?: string } = {}) => (
    <Field label={t(`fields.${name}`)} className={name === "dailyRate" ? "max-w-40" : ""}>
      {name === "address" ? (
        <AddressField
          name={name}
          required={false}
          fillForm={false}
          maxLength={300}
          defaultValue={values[name]}
          className={FIELD_CONTROL}
        />
      ) : (
        <input
          name={name}
          type={opts.type ?? "text"}
          required={opts.required}
          inputMode={name === "dailyRate" ? "decimal" : undefined}
          defaultValue={values[name]}
          className={`${FIELD_CONTROL} ${name === "dailyRate" ? "tabular-nums" : ""}`}
        />
      )}
    </Field>
  );
  return (
    <form
      ref={form}
      // Not <form action>: React would empty the fields after a refusal.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => run(formData));
      }}
      className="bg-background rounded-card shadow-card max-w-2xl space-y-4 border p-4 sm:p-6"
    >
      {field("companyName", { required: true })}
      {field("address")}
      <div className="grid gap-4 sm:grid-cols-2">
        {field("vatNumber")}
        {field("billingEmail", { required: true, type: "email" })}
      </div>
      {field("dailyRate", { required: true })}
      <p className="text-muted text-sm">{t("rateHint")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_PRIMARY}>
          {t("save")}
        </button>
        <span aria-live="polite" className="text-sm">
          {state.error ? (
            <span className="text-danger">{t(`errors.${state.error}`)}</span>
          ) : (
            state.saved && t("saved")
          )}
        </span>
      </div>
    </form>
  );
}
