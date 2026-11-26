"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef } from "react";
import type { AmendContractState } from "@/app/[locale]/admin/bookings/[id]/contract/actions";
import { BUTTON_PRIMARY, LABEL } from "@/components/ui";

const INPUT = "border-field bg-field-background rounded-card w-full border px-3 py-2";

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
  useEffect(() => {
    if (state.done) form.current?.reset();
  }, [state]);

  return (
    <details
      className="rounded-card border p-4 sm:p-5 print:hidden"
      // Kept open once used: closing it would hide the error or the confirmation.
      open={state.error || state.done ? true : undefined}
    >
      <summary className="cursor-pointer py-1.5 text-lg font-semibold">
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
            <label className="block space-y-1">
              <span>{t("driverName")}</span>
              <input name="driverName" maxLength={120} autoComplete="off" className={INPUT} />
            </label>
            <label className="block space-y-1">
              <span>{t("driverLicenseNumber")}</span>
              <input
                name="driverLicenseNumber"
                maxLength={120}
                autoComplete="off"
                spellCheck={false}
                className={INPUT}
              />
            </label>
            <label className="block space-y-1">
              <span>{t("driverIdNumber")}</span>
              <input
                name="driverIdNumber"
                maxLength={120}
                autoComplete="off"
                spellCheck={false}
                className={INPUT}
              />
            </label>
          </div>
          <p className="text-muted text-sm">{t("driverHint")}</p>
        </fieldset>
        {!driverOnly && (
          <>
            <fieldset className="space-y-3">
              <legend className={`${LABEL} text-muted mb-2`}>{t("places")}</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span>{t("pickupPlace")}</span>
                  <input name="pickupPlace" maxLength={300} className={INPUT} />
                </label>
                <label className="block space-y-1">
                  <span>{t("returnPlace")}</span>
                  <input name="returnPlace" maxLength={300} className={INPUT} />
                </label>
              </div>
            </fieldset>
            <label className="block space-y-1">
              <span>{t("clause")}</span>
              <textarea name="clause" rows={3} maxLength={2000} className={INPUT} />
            </label>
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
