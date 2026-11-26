"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, type ReactNode } from "react";
import {
  saveDriverDetailsAction,
  type DriverFormState,
} from "@/app/[locale]/account/documents/actions";
import { BUTTON_PRIMARY, FIELD_ROW, FIELD_WIDTH, LABEL } from "@/components/ui";
import { DateField } from "@/components/date-field";

// Driver details of the customer (contract, ANTAI designation). The Server Action
// re-validates everything (src/lib/driver-form.ts).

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

/** Stored values; dates as YYYY-MM-DD (calendarDay), the format of <input type="date">. */
export type DriverFormValues = {
  phone: string | null;
  birthDate: string | null;
  addressLine: string | null;
  postalCode: string | null;
  city: string | null;
  country: string | null;
  licenseNumber: string | null;
  idDocumentNumber: string | null;
  licenseIssuedOn: string | null;
  licenseExpiresOn: string | null;
};

export function DriverForm({
  values,
  next,
  saveAction,
}: {
  values: DriverFormValues;
  next: string | null;
  /** Staff filling in a customer's details: replaces the action on the signed-in user. */
  saveAction?: (prev: DriverFormState, formData: FormData) => Promise<DriverFormState>;
}) {
  const t = useTranslations("Driver");
  const [state, action, pending] = useActionState<DriverFormState, FormData>(
    saveAction ?? saveDriverDetailsAction.bind(null, next),
    {},
  );

  return (
    <form
      // Not <form action>: React would empty every field after a refusal.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => action(formData));
      }}
      className="bg-surface rounded-card space-y-6 p-4 sm:p-6"
    >
      <DriverFields values={values} />
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={BUTTON_PRIMARY}>
          {pending ? t("saving") : t("save")}
        </button>
        <p aria-live="polite" className="text-sm">
          {state.error ? (
            <span className="text-danger">{t(`errors.${state.error}`)}</span>
          ) : state.saved ? (
            t("saved")
          ) : null}
        </p>
      </div>
    </form>
  );
}

/**
 * Contact and licence fields, without their form: the driver form here, and the booking page of a
 * visitor without an account (same names, same validation, src/lib/driver-form.ts).
 */
export function DriverFields({ values }: { values: Partial<DriverFormValues> }) {
  const t = useTranslations("Driver");
  return (
    <>
      <fieldset className="space-y-4">
        <legend className="mb-4 text-lg">{t("contact")}</legend>
        <div className={FIELD_ROW.twoMedium}>
          <Field label={t("phone")}>
            <input
              name="phone"
              type="tel"
              required
              maxLength={30}
              autoComplete="tel"
              defaultValue={values.phone ?? ""}
              className={INPUT}
            />
          </Field>
          <Field label={t("birthDate")}>
            {/* Opens 18 years back: the minimum age to drive, the usual answer is around there. */}
            <DateField
              name="birthDate"
              required
              max="today"
              openYearsBack={18}
              defaultValue={values.birthDate ?? ""}
            />
          </Field>
        </div>
        <Field label={t("addressLine")}>
          <input
            name="addressLine"
            required
            maxLength={200}
            autoComplete="street-address"
            defaultValue={values.addressLine ?? ""}
            className={INPUT}
          />
        </Field>
        <div className={FIELD_ROW.postalCityCountry}>
          <Field label={t("postalCode")}>
            <input
              name="postalCode"
              required
              maxLength={12}
              autoComplete="postal-code"
              defaultValue={values.postalCode ?? ""}
              className={INPUT}
            />
          </Field>
          <Field label={t("city")}>
            <input
              name="city"
              required
              maxLength={100}
              autoComplete="address-level2"
              defaultValue={values.city ?? ""}
              className={INPUT}
            />
          </Field>
          <Field label={t("country")}>
            <input
              name="country"
              required
              maxLength={60}
              autoComplete="country-name"
              defaultValue={values.country ?? "France"}
              className={INPUT}
            />
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-4 text-lg">{t("license")}</legend>
        <Field label={t("licenseNumber")} hint={t("licenseNumberHint")}>
          <input
            name="licenseNumber"
            required
            maxLength={30}
            autoComplete="off"
            defaultValue={values.licenseNumber ?? ""}
            className={`${INPUT} ${FIELD_WIDTH.medium} font-mono uppercase`}
          />
        </Field>
        <div className={FIELD_ROW.twoMedium}>
          <Field label={t("licenseIssuedOn")} hint={t("licenseIssuedOnHint")}>
            <DateField
              name="licenseIssuedOn"
              required
              max="today"
              defaultValue={values.licenseIssuedOn ?? ""}
            />
          </Field>
          <Field label={t("licenseExpiresOn")} hint={t("licenseExpiresOnHint")}>
            <DateField name="licenseExpiresOn" defaultValue={values.licenseExpiresOn ?? ""} />
          </Field>
        </div>
        <p className="text-muted text-sm">{t("licenseChangeNote")}</p>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-4 text-lg">{t("idDocument")}</legend>
        <Field label={t("idDocumentNumber")} hint={t("idDocumentNumberHint")}>
          <input
            name="idDocumentNumber"
            required
            maxLength={30}
            autoComplete="off"
            spellCheck={false}
            defaultValue={values.idDocumentNumber ?? ""}
            className={`${INPUT} ${FIELD_WIDTH.medium} font-mono uppercase`}
          />
        </Field>
      </fieldset>
    </>
  );
}
