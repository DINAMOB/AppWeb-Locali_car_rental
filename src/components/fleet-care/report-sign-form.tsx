"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { SignaturePad } from "@/components/signature-pad";
import { BUTTON_PRIMARY } from "@/components/ui";

/** "changed": damage was added to the report while it was read; the page now shows it. */
export type ReportSignState = { error?: "invalid" | "changed" };

/**
 * Signs a condition report already saved (D68), from the customer's account or on the agency's
 * device. No name to type: the signer is the customer of the booking.
 */
export function ReportSignForm({
  action,
  signer,
}: {
  action: (prev: ReportSignState, formData: FormData) => Promise<ReportSignState>;
  signer: string;
}) {
  const t = useTranslations("FleetCare.signature");
  const [state, run, pending] = useActionState(action, {});
  return (
    <form action={run} className="max-w-xl space-y-4">
      <SignaturePad
        label={t("of", { name: signer })}
        hint={t("statement")}
        clearLabel={t("clear")}
        requiredMessage={t("required")}
      />
      {state.error && (
        <p role="alert" className="text-danger text-[0.9375rem] font-medium">
          {t(`errors.${state.error}`)}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className={`${BUTTON_PRIMARY} max-md:w-full`}
      >
        {t("submit")}
      </button>
    </form>
  );
}
