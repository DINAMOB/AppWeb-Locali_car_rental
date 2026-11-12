"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { LABEL } from "@/components/ui";
import type { AdminActionState } from "@/lib/admin-action";

const INPUT = "rounded-control border-field bg-field-background w-40 border px-3 py-2 tabular-nums";
const DANGER =
  "rounded-control border-field bg-field-background text-danger inline-flex min-h-12 items-center justify-center px-4 text-sm disabled:cursor-not-allowed disabled:opacity-50";

/** Staff keeps part of a held deposit. The Server Action re-checks the role and the amount. */
export function DepositCaptureForm({
  action,
}: {
  action: (prev: AdminActionState, formData: FormData) => Promise<AdminActionState>;
}) {
  const t = useTranslations("Admin");
  const [state, run, pending] = useActionState(action, {});
  return (
    <form
      action={run}
      onSubmit={(e) => {
        if (!window.confirm(t("deposit.captureConfirm"))) e.preventDefault();
      }}
      className="flex flex-wrap items-end gap-3"
    >
      <label>
        <span className={`${LABEL} text-muted mb-1 block`}>{t("deposit.captureAmount")}</span>
        <input name="amount" inputMode="decimal" required placeholder="0,00" className={INPUT} />
      </label>
      <button type="submit" disabled={pending} className={DANGER}>
        {t("deposit.capture")}
      </button>
      {state.error && (
        <span role="alert" className="text-danger text-sm">
          {t(`errors.${state.error}`)}
        </span>
      )}
    </form>
  );
}
