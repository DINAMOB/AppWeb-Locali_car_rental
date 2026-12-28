"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef } from "react";
import type { AmendContractState } from "@/app/[locale]/admin/bookings/[id]/contract/actions";
import { BUTTON_PRIMARY, DISCLOSURE, FIELD_CONTROL, LABEL } from "@/components/ui";
import { AddressField } from "@/components/address-field";
import { Field } from "@/components/field";
import { useFieldError } from "@/lib/form-errors";

const INPUT = FIELD_CONTROL;
const ERROR_FIELDS = {
  driverIncomplete: "driverName",
  driverLicenseInvalid: "driverLicenseNumber",
  driverIdInvalid: "driverIdNumber",
};

/**
 * Staff form of a contract amendment: an added driver (with the documents checked at the
 * counter), new places, or an agreed clause. Submitted by hand so a refused form keeps what was
 * typed; emptied once the amendment is recorded.
 */
export function AmendmentForm({
  action,
  driverOnly = false,
}: {
  action: (state: AmendContractState, formData: FormData) => Promise<AmendContractState>;
  /** The booking page's shortcut: only "add a driver", same amendment underneath. */
  driverOnly?: boolean;
}) {
  const t = useTranslations("Admin.amendment");
  const [state, formAction, pending] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null);
  useFieldError(form, state, ERROR_FIELDS);
  useEffect(() => {
    if (state.done) form.current?.reset();
  }, [state]);

  return (
    <details
      className={
        driverOnly
          ? "border-t pt-4"
          : "bg-background rounded-card shadow-card border p-4 sm:p-5 print:hidden"
      }
      // Kept open once used: closing it would hide the error or the confirmation.
      open={state.error || state.done ? true : undefined}
    >
      <summary className={`${DISCLOSURE} ${driverOnly ? "text-base" : "text-lg"}`}>
        {t(driverOnly ? "addDriver" : "title")}
      </summary>
      <form
        ref={form}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          startTransition(() => formAction(data));
        }}
        className="mt-4 space-y-6"
        noValidate
      >
        <p className="text-muted max-w-prose text-sm">
          {t(driverOnly ? "addDriverIntro" : "intro")}
        </p>
        <fieldset className="space-y-3">
          <legend className={`${LABEL} text-muted mb-2`}>{t("driver")}</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t("driverName")}>
              <input name="driverName" maxLength={120} autoComplete="off" className={INPUT} />
            </Field>
            <Field label={t("driverLicenseNumber")}>
              <input
                name="driverLicenseNumber"
                maxLength={30}
                placeholder={t("driverLicenseExample")}
                autoComplete="off"
                spellCheck={false}
                className={`${INPUT} font-mono uppercase`}
              />
            </Field>
            <Field label={t("driverIdNumber")}>
              <input
                name="driverIdNumber"
                maxLength={30}
                placeholder={t("driverIdExample")}
                autoComplete="off"
                spellCheck={false}
                className={`${INPUT} font-mono uppercase`}
              />
            </Field>
          </div>
          <p className="text-muted text-sm">{t("driverHint")}</p>
        </fieldset>
        {!driverOnly && (
          <>
            <fieldset className="space-y-3">
              <legend className={`${LABEL} text-muted mb-2`}>{t("places")}</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("pickupPlace")}>
                  <AddressField
                    name="pickupPlace"
                    defaultValue=""
                    required={false}
                    fillForm={false}
                    maxLength={300}
                    className={INPUT}
                  />
                </Field>
                <Field label={t("returnPlace")}>
                  <AddressField
                    name="returnPlace"
                    defaultValue=""
                    required={false}
                    fillForm={false}
                    maxLength={300}
                    className={INPUT}
                  />
                </Field>
              </div>
            </fieldset>
            <Field label={t("clause")}>
              <textarea name="clause" rows={3} maxLength={2000} className={INPUT} />
            </Field>
          </>
        )}
        <p role="alert" className="text-danger empty:hidden">
          {state.error && t(`errors.${state.error}`)}
        </p>
        <p role="status" className="font-medium empty:hidden">
          {state.done && !pending && t("done")}
        </p>
        <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_PRIMARY}>
          {pending ? t("submitting") : t("submit")}
        </button>
      </form>
    </details>
  );
}
