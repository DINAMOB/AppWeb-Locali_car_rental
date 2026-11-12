"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { BUTTON_PRIMARY, LABEL } from "@/components/ui";
import type { AdminActionState } from "@/lib/admin-action";
import { COUNTER_PAYMENT_METHODS } from "@/lib/payment";

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

/**
 * Staff records a payment taken on site: this confirms the booking and issues the invoice.
 * The Server Action re-checks the role, the method and the current state; the amount is the
 * booking total, read on the server. `total` is only displayed.
 */
export function PaymentForm({
  action,
  total,
  label,
}: {
  action: (prev: AdminActionState, formData: FormData) => Promise<AdminActionState>;
  total: string;
  /** Button text, when it is not the payment at vehicle collection. */
  label?: string;
}) {
  const t = useTranslations("Admin");
  const [state, run, pending] = useActionState(action, {});
  return (
    <form
      action={run}
      // Issues the invoice: it cannot be undone, so the amount and the method are confirmed.
      onSubmit={(e) => {
        const select = e.currentTarget.elements.namedItem("method") as HTMLSelectElement | null;
        const method = select?.selectedOptions[0]?.text ?? "";
        if (!window.confirm(t("payment.confirm", { total, method }))) e.preventDefault();
      }}
      className="flex flex-wrap items-end gap-3"
    >
      <label className="min-w-40">
        <span className={`${LABEL} text-muted mb-1 block`}>{t("payment.methodLabel")}</span>
        <select name="method" required defaultValue="" className={INPUT}>
          <option value="" disabled>
            {t("payment.choose")}
          </option>
          {COUNTER_PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {t(`payment.method.${m}`)}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_PRIMARY}>
        {pending ? t("working") : (label ?? t("payment.submit", { total }))}
      </button>
      {state.error && (
        <span role="alert" className="text-danger text-sm">
          {t(`errors.${state.error}`)}
        </span>
      )}
    </form>
  );
}
