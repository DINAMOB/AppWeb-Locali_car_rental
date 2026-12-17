"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useActionState } from "react";
import { Field } from "@/components/field";
import { BUTTON_PRIMARY, FIELD_CONTROL } from "@/components/ui";
import type { AdminActionState } from "@/lib/admin-action";
import { parseEurosToCents } from "@/lib/fleet-care";
import { formatCents } from "@/lib/money";
import { CHARGE_NOTE_MAX } from "@/lib/return-charges";

/**
 * One return fee to decide (D59): the proposed amount prefilled, staff charges it as is or types
 * another one with the reason. Not charging = not submitting. The server computes the proposal
 * again and refuses a changed amount without a reason.
 */
export function ReturnChargeForm({
  action,
  id,
  defaultAmount,
}: {
  action: (prev: AdminActionState, formData: FormData) => Promise<AdminActionState>;
  /** Unique per form on the page (ids of the error and note). */
  id: string;
  /** The proposal in euros ("45,00"), empty when the scale proposes nothing. */
  defaultAmount: string;
}) {
  const t = useTranslations("Admin.returnCharges");
  const ta = useTranslations("Admin");
  const format = useFormatter();
  const [state, run, pending] = useActionState(action, {});
  const errorId = `${id}-error`;
  return (
    <form
      action={run}
      onSubmit={(e) => {
        const cents = parseEurosToCents(String(new FormData(e.currentTarget).get("amount") ?? ""));
        if (cents === null) return; // the server refuses it with a message
        if (!window.confirm(t("confirm", { amount: formatCents(format, cents) }))) {
          e.preventDefault();
        }
      }}
      className="flex flex-wrap items-end gap-3"
    >
      <Field label={t("amount")} className="w-36">
        <input
          name="amount"
          inputMode="decimal"
          required
          autoComplete="off"
          defaultValue={defaultAmount}
          placeholder={ta("amountPlaceholder")}
          aria-invalid={state.error === "invalidAmount" ? true : undefined}
          data-invalid={state.error === "invalidAmount" ? "" : undefined}
          aria-describedby={state.error ? errorId : undefined}
          className={`${FIELD_CONTROL} tabular-nums`}
        />
      </Field>
      <Field label={t("note")} className="min-w-48 flex-1">
        <input
          name="note"
          maxLength={CHARGE_NOTE_MAX}
          autoComplete="off"
          aria-invalid={state.error === "noteRequired" ? true : undefined}
          data-invalid={state.error === "noteRequired" ? "" : undefined}
          aria-describedby={state.error ? errorId : undefined}
          className={FIELD_CONTROL}
        />
      </Field>
      <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_PRIMARY}>
        {pending ? ta("working") : t("charge")}
      </button>
      {state.error && (
        <span id={errorId} role="alert" className="text-danger w-full text-sm">
          {ta(`errors.${state.error}`)}
        </span>
      )}
    </form>
  );
}
