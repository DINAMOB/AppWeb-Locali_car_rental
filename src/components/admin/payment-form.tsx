"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { LineIcon, type LineIconName } from "@/components/line-icon";
import { BUTTON_PRIMARY, PHONE_ACTION } from "@/components/ui";
import type { AdminActionState } from "@/lib/admin-action";
import { COUNTER_PAYMENT_METHODS } from "@/lib/payment";

const ICONS: Record<(typeof COUNTER_PAYMENT_METHODS)[number], LineIconName> = {
  CARD: "card",
  CASH: "cash",
  CHECK: "cheque",
  TRANSFER: "transfer",
};

/**
 * Staff records a payment taken on site: this confirms the booking and issues the invoice.
 * The Server Action re-checks the role, the method and the current state; the amount is the
 * booking total, read on the server. `total` is only displayed. The method is one tap, none
 * chosen beforehand: it is printed on the invoice.
 */
export function PaymentForm({
  action,
  total,
  label,
  kind = "rental",
  docked = false,
}: {
  action: (prev: AdminActionState, formData: FormData) => Promise<AdminActionState>;
  total: string;
  /** Button text, when it is not the payment at vehicle collection. */
  label?: string;
  /** The payment at collection, the balance after a price change, or a refund (D36). */
  kind?: "rental" | "balance" | "refund";
  /** The page's next step: on phones its button stays at the bottom of the screen. */
  docked?: boolean;
}) {
  const t = useTranslations("Admin");
  const [state, run, pending] = useActionState(action, {});
  return (
    <form
      action={run}
      // Issues the invoice: it cannot be undone, so the amount and the method are confirmed.
      onSubmit={(e) => {
        const picked = COUNTER_PAYMENT_METHODS.find(
          (m) => m === new FormData(e.currentTarget).get("method"),
        );
        const method = picked ? t(`payment.method.${picked}`) : "";
        const key =
          kind === "balance"
            ? "payment.balanceConfirm"
            : kind === "refund"
              ? "payment.refundConfirm"
              : "payment.confirm";
        if (!window.confirm(t(key, { total, method }))) e.preventDefault();
      }}
      className="w-full space-y-4"
    >
      <fieldset>
        <legend className="mb-2 text-[0.9375rem] font-semibold">{t("payment.methodLabel")}</legend>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))]">
          {COUNTER_PAYMENT_METHODS.map((m) => (
            <label
              key={m}
              className="rounded-control border-field bg-field-background hover:border-foreground has-checked:bg-selected has-checked:text-selected-foreground has-focus-visible:outline-accent relative flex min-h-12 cursor-pointer items-center justify-center gap-2 border px-2 text-center text-[0.9375rem] font-semibold transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
            >
              <input
                type="radio"
                name="method"
                value={m}
                required
                // Over the whole box, unseen: the browser's "choose one" points at the right place.
                className="absolute inset-0 cursor-pointer appearance-none"
              />
              <LineIcon name={ICONS[m]} className="size-5" />
              {t(`payment.tile.${m}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className={docked ? PHONE_ACTION : ""}>
        <button
          type="submit"
          disabled={pending}
          aria-busy={pending}
          className={`${BUTTON_PRIMARY} max-sm:w-full sm:min-w-64`}
        >
          {pending ? t("working") : (label ?? t("payment.submit", { total }))}
        </button>
        {state.error && (
          <p role="alert" className="text-danger mt-2 text-sm">
            {t(`errors.${state.error}`)}
          </p>
        )}
      </div>
    </form>
  );
}
