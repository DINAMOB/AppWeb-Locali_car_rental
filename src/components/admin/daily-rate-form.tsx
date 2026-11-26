"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useId } from "react";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, LABEL } from "@/components/ui";
import type { AdminFormState } from "@/lib/admin-action";

const INPUT = "rounded-control border-field bg-field-background w-32 border px-3 py-2";

/**
 * Quick change of a vehicle's daily rate, folded under the rate on its page. Bookings already
 * taken keep their own rate. The Server Action re-checks the FLEET right and the amount.
 */
export function DailyRateForm({
  action,
  current,
}: {
  action: (prev: AdminFormState, formData: FormData) => Promise<AdminFormState>;
  /** Current rate in euros, as typed in the vehicle form ("45,00"). */
  current: string;
}) {
  const t = useTranslations("Admin");
  const [state, run, pending] = useActionState(action, {});
  const id = useId();
  return (
    <details className="group">
      <summary
        className={`${BUTTON_SECONDARY} cursor-pointer list-none text-sm [&::-webkit-details-marker]:hidden`}
      >
        {t("dailyRateForm.open")}
      </summary>
      <form
        // Not <form action>: React would empty the field after a refusal.
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          startTransition(() => run(formData));
        }}
        className="mt-3 space-y-2"
      >
        <label className="block">
          <span className={`${LABEL} text-muted mb-1 block`}>{t("dailyRateForm.label")}</span>
          <input
            name="dailyRate"
            inputMode="decimal"
            required
            defaultValue={current}
            aria-describedby={`${id}-hint`}
            className={`${INPUT} tabular-nums`}
          />
        </label>
        <p id={`${id}-hint`} className="text-muted text-xs">
          {t("dailyRateForm.hint")}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_PRIMARY}>
            {pending ? t("working") : t("dailyRateForm.save")}
          </button>
          <span aria-live="polite" className="text-sm">
            {state.error ? (
              <span className="text-danger">{t(`errors.${state.error}`)}</span>
            ) : (
              state.done && t("dailyRateForm.saved")
            )}
          </span>
        </div>
      </form>
    </details>
  );
}
