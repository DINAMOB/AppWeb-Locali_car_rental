"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Field } from "@/components/field";
import { BUTTON_PRIMARY, FIELD_CONTROL } from "@/components/ui";
import type { AdminActionState } from "@/lib/admin-action";
import { COUNTER_PAYMENT_METHODS } from "@/lib/payment";

/**
 * Staff records a payment taken on site: this confirms the booking and issues the invoice.
 * The Server Action re-checks the role, the method and the current state; the amount is the
 * booking total, read on the server. `total` is only displayed.
 */
export function PaymentForm({
  action,
  total,
  label,
  kind = "rental",
}: {
  action: (prev: AdminActionState, formData: FormData) => Promise<AdminActionState>;
  total: string;
  /** Button text, when it is not the payment at vehicle collection. */
  label?: string;
  /** The payment at collection, the balance after a price change, or a refund (D36). */
  kind?: "rental" | "balance" | "refund";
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
        const key =
          kind === "balance"
            ? "payment.balanceConfirm"
            : kind === "refund"
              ? "payment.refundConfirm"
              : "payment.confirm";
        if (!window.confirm(t(key, { total, method }))) e.preventDefault();
      }}
      className="flex flex-wrap items-end gap-3"
    >
      <Field label={t("payment.methodLabel")} className="min-w-40">
        <select name="method" required defaultValue="" className={FIELD_CONTROL}>
          <option value="" disabled>
            {t("payment.choose")}
          </option>
          {COUNTER_PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {t(`payment.method.${m}`)}
            </option>
          ))}
        </select>
      </Field>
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
