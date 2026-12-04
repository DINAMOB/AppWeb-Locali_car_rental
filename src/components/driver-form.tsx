"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useRef } from "react";
import {
  saveDriverDetailsAction,
  type DriverFormState,
} from "@/app/[locale]/account/documents/actions";
import {
  BUTTON_PRIMARY,
  FIELD_CONTROL,
  FIELD_PICKER,
  FIELD_ROW,
  FIELD_WIDTH,
} from "@/components/ui";
import { Field } from "@/components/field";
import { DOCUMENT_NUMBER_PATTERN, DRIVER_ERROR_FIELDS, PHONE_PATTERN } from "@/lib/driver-form";
import { useFieldError } from "@/lib/form-errors";
import { DateField } from "@/components/date-field";
import { AddressField } from "@/components/address-field";
import { CountryField } from "@/components/country-field";

// Driver details of the customer (contract, ANTAI designation). The Server Action
// re-validates everything (src/lib/driver-form.ts).

const INPUT = FIELD_CONTROL;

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
  const form = useRef<HTMLFormElement>(null);
  useFieldError(form, state, DRIVER_ERROR_FIELDS);

  return (
    <form
      ref={form}
      // Not <form action>: React would empty every field after a refusal.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => action(formData));
      }}
      // The page's card (SettingsCard) gives the frame.
      className="space-y-6"
    >
      <DriverFields values={values} />
      {/* Only when a licence is already on file: changing it means a new check. */}
      {values.licenseIssuedOn && <p className="text-muted text-sm">{t("licenseChangeNote")}</p>}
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
              pattern={PHONE_PATTERN}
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
              min="today-110y"
              max="today-16y"
              openYearsBack={18}
              className={FIELD_PICKER}
              defaultValue={values.birthDate ?? ""}
            />
          </Field>
        </div>
        <Field label={t("addressLine")}>
          <AddressField defaultValue={values.addressLine ?? ""} className={INPUT} />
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
            <CountryField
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
        <Field
          label={t("licenseNumber")}
          hint={t("licenseNumberHint")}
          className={FIELD_WIDTH.medium}
        >
          <input
            name="licenseNumber"
            maxLength={30}
            pattern={DOCUMENT_NUMBER_PATTERN}
            spellCheck={false}
            autoComplete="off"
            defaultValue={values.licenseNumber ?? ""}
            className={`${INPUT} font-mono uppercase`}
          />
        </Field>
        <div className={FIELD_ROW.twoMedium}>
          <Field label={t("licenseIssuedOn")} hint={t("licenseIssuedOnHint")}>
            <DateField
              name="licenseIssuedOn"
              required
              max="today"
              after="birthDate"
              className={FIELD_PICKER}
              defaultValue={values.licenseIssuedOn ?? ""}
            />
          </Field>
          <Field label={t("licenseExpiresOn")} hint={t("licenseExpiresOnHint")}>
            <DateField
              name="licenseExpiresOn"
              after="licenseIssuedOn"
              afterStrict
              className={FIELD_PICKER}
              defaultValue={values.licenseExpiresOn ?? ""}
            />
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-4 text-lg">{t("idDocument")}</legend>
        <Field
          label={t("idDocumentNumber")}
          hint={t("idDocumentNumberHint")}
          className={FIELD_WIDTH.medium}
        >
          <input
            name="idDocumentNumber"
            maxLength={30}
            pattern={DOCUMENT_NUMBER_PATTERN}
            autoComplete="off"
            spellCheck={false}
            defaultValue={values.idDocumentNumber ?? ""}
            className={`${INPUT} font-mono uppercase`}
          />
        </Field>
      </fieldset>
    </>
  );
}
