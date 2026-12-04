"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useId, useRef } from "react";
import { Field } from "@/components/field";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_CONTROL } from "@/components/ui";
import { useFieldError } from "@/lib/form-errors";
import type { AdminFormState } from "@/lib/admin-action";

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
  const form = useRef<HTMLFormElement>(null);
  useFieldError(form, state, { invalidAmount: "dailyRate", invalidForm: "dailyRate" });
  return (
    <details className="group">
      <summary
        className={`${BUTTON_SECONDARY} cursor-pointer list-none text-sm [&::-webkit-details-marker]:hidden`}
      >
        {t("dailyRateForm.open")}
      </summary>
      <form
        ref={form}
        // Not <form action>: React would empty the field after a refusal.
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          startTransition(() => run(formData));
        }}
        className="mt-3 space-y-2"
      >
        <Field
          label={t("dailyRateForm.label")}
          hint={t("dailyRateForm.hint")}
          hintId={`${id}-hint`}
          className="w-32"
        >
          <input
            name="dailyRate"
            inputMode="decimal"
            required
            defaultValue={current}
            aria-describedby={`${id}-hint`}
            className={`${FIELD_CONTROL} tabular-nums`}
          />
        </Field>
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
