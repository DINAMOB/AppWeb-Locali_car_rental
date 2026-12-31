"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useRef, useState, type ReactNode } from "react";
import { AddressField, CommuneField } from "@/components/address-field";
import { CountryField } from "@/components/country-field";
import { DateField } from "@/components/date-field";
import type { DriverFormValues } from "@/components/driver-form";
import { Field } from "@/components/field";
import { LineIcon } from "@/components/line-icon";
import {
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  FIELD_CONTROL,
  FIELD_PICKER,
  FIELD_ROW,
} from "@/components/ui";
import {
  DOCUMENT_NUMBER_PATTERN,
  DRIVER_ERROR_FIELDS,
  PHONE_PATTERN,
  type DriverFormError,
} from "@/lib/driver-form";
import { useFieldError } from "@/lib/form-errors";
import { readIdentity, readLicense } from "@/lib/id-scan";
import { FIRST_NAME_FIELD, LAST_NAME_FIELD } from "@/lib/person-name";
import { MRZ_CHARACTERS, photoCanvas, readText } from "@/lib/photo-text";
import { agencyDayAndTime } from "@/lib/rental-search";

// First two steps of an agency booking (owner request 2026-12-28): the customer, then the licence,
// each filled in by a photo of the document. The photo is read on this device and never sent; what
// is read is a proposal, staff compares it with the original before going on.

export type ClientStepState = { error?: DriverFormError | "invalidClient" };
type Save = (prev: ClientStepState, formData: FormData) => Promise<ClientStepState>;

const ERROR_FIELDS = { ...DRIVER_ERROR_FIELDS, invalidClient: LAST_NAME_FIELD };
const NUMBER = `${FIELD_CONTROL} font-mono uppercase`;

function StepForm({ save, submit, children }: { save: Save; submit: string; children: ReactNode }) {
  const t = useTranslations("Driver");
  const [state, action, pending] = useActionState(save, {});
  const form = useRef<HTMLFormElement>(null);
  useFieldError(form, state, ERROR_FIELDS);
  return (
    <form
      ref={form}
      // Not <form action>: React would empty every field after a refusal.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => action(formData));
      }}
      className="space-y-4"
    >
      {children}
      {state.error && (
        <p role="alert" className="text-danger text-sm">
          {t(`errors.${state.error}`)}
        </p>
      )}
      <button type="submit" disabled={pending} className={`${BUTTON_PRIMARY} max-sm:w-full`}>
        {pending ? t("saving") : submit}
      </button>
    </form>
  );
}

/** Takes or picks a photo and gives it to `read`, which says whether something was found. */
function ScanButton({
  label,
  hint,
  read,
}: {
  label: string;
  hint: string;
  read: (canvas: HTMLCanvasElement) => Promise<boolean>;
}) {
  const t = useTranslations("Driver.scan");
  const [status, setStatus] = useState<"idle" | "reading" | "read" | "failed">("idle");
  async function onFile(file: File | undefined) {
    if (!file) return;
    setStatus("reading");
    try {
      setStatus((await read(await photoCanvas(file))) ? "read" : "failed");
    } catch {
      setStatus("failed");
    }
  }
  const reading = status === "reading";
  return (
    <div className="bg-surface rounded-card space-y-2 p-4">
      <label
        className={`${BUTTON_SECONDARY} has-focus-visible:outline-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 max-sm:w-full ${reading ? "cursor-wait" : "cursor-pointer"}`}
      >
        <LineIcon name="camera" className="size-5" />
        {reading ? t("reading") : label}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          disabled={reading}
          onChange={(e) => {
            void onFile(e.target.files?.[0]);
            e.target.value = ""; // the same photo can be picked again
          }}
        />
      </label>
      <p
        aria-live="polite"
        className={`text-sm ${status === "failed" ? "text-danger" : "text-muted"}`}
      >
        {status === "read" ? t("read") : status === "failed" ? t("failed") : hint}
      </p>
    </div>
  );
}

export type NewClientDefaults = { lastName: string; email: string };

/** Step 1: who the customer is. `created`: an existing customer, whose name and email stay. */
export function IdentityStepForm({
  save,
  submit,
  values,
  newClient,
  labels,
}: {
  save: Save;
  submit: string;
  values: Partial<DriverFormValues>;
  newClient?: NewClientDefaults;
  labels: { firstName: string; lastName: string; email: string; emailNote: string };
}) {
  const t = useTranslations("Driver");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState(newClient?.lastName ?? "");
  const [birthDate, setBirthDate] = useState(values.birthDate ?? "");
  const [idNumber, setIdNumber] = useState(values.idDocumentNumber ?? "");

  async function read(canvas: HTMLCanvasElement) {
    const today = agencyDayAndTime(new Date()).day;
    const text = await readText(canvas, {
      only: MRZ_CHARACTERS,
      found: (text) => Object.keys(readIdentity(text, today)).length > 0,
    });
    const found = readIdentity(text, today);
    if (found.firstName) setFirstName(found.firstName);
    if (found.lastName) setLastName(found.lastName);
    if (found.birthDate) setBirthDate(found.birthDate);
    if (found.idDocumentNumber) setIdNumber(found.idDocumentNumber);
    return Object.keys(found).length > 0;
  }

  return (
    <StepForm save={save} submit={submit}>
      <ScanButton label={t("scan.identity")} hint={t("scan.identityHint")} read={read} />
      {newClient && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={labels.firstName}>
            <input
              name={FIRST_NAME_FIELD}
              required
              maxLength={50}
              autoComplete="off"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className={FIELD_CONTROL}
            />
          </Field>
          <Field label={labels.lastName}>
            <input
              name={LAST_NAME_FIELD}
              required
              maxLength={50}
              autoComplete="off"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className={FIELD_CONTROL}
            />
          </Field>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("birthDate")}>
          <DateField
            name="birthDate"
            required
            min="today-110y"
            max="today-16y"
            openYearsBack={18}
            className={FIELD_PICKER}
            value={birthDate}
            onChange={setBirthDate}
          />
        </Field>
        <Field label={t("idDocumentNumber")}>
          <input
            name="idDocumentNumber"
            maxLength={30}
            pattern={DOCUMENT_NUMBER_PATTERN}
            autoComplete="off"
            spellCheck={false}
            value={idNumber}
            onChange={(e) => setIdNumber(e.target.value)}
            className={NUMBER}
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {newClient && (
          <Field label={labels.email} hint={labels.emailNote}>
            <input
              type="email"
              name="email"
              defaultValue={newClient.email}
              autoComplete="off"
              className={FIELD_CONTROL}
            />
          </Field>
        )}
        <Field label={t("phone")}>
          <input
            name="phone"
            type="tel"
            required
            maxLength={30}
            pattern={PHONE_PATTERN}
            autoComplete="off"
            defaultValue={values.phone ?? ""}
            className={FIELD_CONTROL}
          />
        </Field>
      </div>
      <Field label={t("addressLine")}>
        <AddressField defaultValue={values.addressLine ?? ""} className={FIELD_CONTROL} />
      </Field>
      <div className={FIELD_ROW.postalCityCountry}>
        <Field label={t("postalCode")}>
          <CommuneField
            kind="postcode"
            defaultValue={values.postalCode ?? ""}
            className={FIELD_CONTROL}
          />
        </Field>
        <Field label={t("city")}>
          <CommuneField kind="city" defaultValue={values.city ?? ""} className={FIELD_CONTROL} />
        </Field>
        <Field label={t("country")}>
          <CountryField
            name="country"
            required
            maxLength={60}
            autoComplete="off"
            defaultValue={values.country ?? "France"}
            className={FIELD_CONTROL}
          />
        </Field>
      </div>
    </StepForm>
  );
}

/** Step 2: the licence, front (number, expiry) then back (day obtained), in any order. */
export function LicenseStepForm({
  save,
  submit,
  values,
}: {
  save: Save;
  submit: string;
  values: Partial<DriverFormValues>;
}) {
  const t = useTranslations("Driver");
  const [number, setNumber] = useState(values.licenseNumber ?? "");
  const [issuedOn, setIssuedOn] = useState(values.licenseIssuedOn ?? "");
  const [expiresOn, setExpiresOn] = useState(values.licenseExpiresOn ?? "");

  async function read(canvas: HTMLCanvasElement, rows: boolean) {
    const found = readLicense(await readText(canvas, { rows }), agencyDayAndTime(new Date()).day);
    if (found.licenseNumber) setNumber(found.licenseNumber);
    if (found.licenseIssuedOn) setIssuedOn(found.licenseIssuedOn);
    if (found.licenseExpiresOn) setExpiresOn(found.licenseExpiresOn);
    return Object.keys(found).length > 0;
  }

  return (
    <StepForm save={save} submit={submit}>
      <div className="grid gap-3 sm:grid-cols-2">
        <ScanButton
          label={t("scan.licenseFront")}
          hint={t("scan.licenseFrontHint")}
          read={(c) => read(c, false)}
        />
        <ScanButton
          label={t("scan.licenseBack")}
          hint={t("scan.licenseBackHint")}
          read={(c) => read(c, true)}
        />
      </div>
      {/* Read by the date field below (after="birthDate"); the server uses the stored one. */}
      <input type="hidden" name="birthDate" value={values.birthDate ?? ""} />
      <Field label={t("licenseNumber")} hint={t("licenseNumberHint")}>
        <input
          name="licenseNumber"
          maxLength={30}
          pattern={DOCUMENT_NUMBER_PATTERN}
          spellCheck={false}
          autoComplete="off"
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          className={NUMBER}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("licenseIssuedOn")} hint={t("scan.issuedHint")}>
          <DateField
            name="licenseIssuedOn"
            required
            max="today"
            after="birthDate"
            afterMessage={t("licenseBeforeBirth")}
            className={FIELD_PICKER}
            value={issuedOn}
            onChange={setIssuedOn}
          />
        </Field>
        <Field label={t("licenseExpiresOn")} hint={t("licenseExpiresOnHint")}>
          <DateField
            name="licenseExpiresOn"
            after="licenseIssuedOn"
            afterStrict
            className={FIELD_PICKER}
            value={expiresOn}
            onChange={setExpiresOn}
          />
        </Field>
      </div>
    </StepForm>
  );
}
