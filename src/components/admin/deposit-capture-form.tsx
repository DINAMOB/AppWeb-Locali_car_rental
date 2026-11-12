"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useActionState } from "react";
import { BUTTON_DANGER, LABEL } from "@/components/ui";
import type { AdminActionState } from "@/lib/admin-action";
import { parseEurosToCents } from "@/lib/fleet-care";
import { formatCents } from "@/lib/money";

const INPUT =
  "rounded-control border-field bg-field-background min-h-12 w-40 border px-3 py-2 tabular-nums";

/** Staff keeps part of a held deposit. The Server Action re-checks the role and the amount. */
export function DepositCaptureForm({
  action,
}: {
  action: (prev: AdminActionState, formData: FormData) => Promise<AdminActionState>;
}) {
  const t = useTranslations("Admin");
  const format = useFormatter();
  const [state, run, pending] = useActionState(action, {});
  return (
    <form
      action={run}
      onSubmit={(e) => {
        // The amount is repeated in the question: a slip (8000 for 800) cannot be undone.
        const cents = parseEurosToCents(String(new FormData(e.currentTarget).get("amount") ?? ""));
        if (cents === null) return; // the server refuses it with a message
        if (!window.confirm(t("deposit.captureConfirm", { amount: formatCents(format, cents) }))) {
          e.preventDefault();
        }
      }}
      className="flex flex-wrap items-end gap-3"
    >
      <label>
        <span className={`${LABEL} text-muted mb-1 block`}>{t("deposit.captureAmount")}</span>
        <input
          name="amount"
          inputMode="decimal"
          required
          autoComplete="off"
          placeholder={t("amountPlaceholder")}
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? "deposit-capture-error" : undefined}
          className={INPUT}
        />
      </label>
      <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_DANGER}>
        {pending ? t("working") : t("deposit.capture")}
      </button>
      {state.error && (
        <span id="deposit-capture-error" role="alert" className="text-danger text-sm">
          {t(`errors.${state.error}`)}
        </span>
      )}
    </form>
  );
}
