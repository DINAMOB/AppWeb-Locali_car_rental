"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState } from "react";
import { LABEL } from "@/components/ui";
import { MAX_NOTE_LENGTH, type AdminActionState } from "@/lib/admin-action";

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";
const DANGER =
  "rounded-control border-field bg-field-background text-danger inline-flex min-h-12 items-center justify-center px-4 text-sm disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Refusal or cancellation that the customer is told about: staff picks a reason, may add a
 * note (required with "other"), then confirms. Folded behind its button until opened.
 * The Server Action re-checks the role, the reason and the current state.
 */
export function ReasonForm({
  action,
  label,
  reasons,
  submit,
}: {
  action: (prev: AdminActionState, formData: FormData) => Promise<AdminActionState>;
  /** Text of the folded button, e.g. "Cancel booking". */
  label: string;
  /** Reason keys with their translated labels, in display order. */
  reasons: { value: string; label: string }[];
  /** Text of the final button, e.g. "Cancel and notify the customer". */
  submit: string;
}) {
  const t = useTranslations("Admin");
  const [state, run, pending] = useActionState(action, {});
  return (
    <details className="w-full">
      <summary className={`${DANGER} cursor-pointer list-none`}>{label}</summary>
      <form
        // Not <form action>: React would empty the note after a refusal.
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          startTransition(() => run(formData));
        }}
        className="bg-surface rounded-card mt-3 max-w-xl space-y-4 p-4"
      >
        <label className="block">
          <span className={`${LABEL} text-muted mb-1 block`}>{t("reasonForm.reason")}</span>
          <select name="reason" required defaultValue="" className={INPUT}>
            <option value="" disabled>
              {t("reasonForm.choose")}
            </option>
            {reasons.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={`${LABEL} text-muted mb-1 block`}>{t("reasonForm.note")}</span>
          <textarea name="note" rows={3} maxLength={MAX_NOTE_LENGTH} className={INPUT} />
          <span className="text-muted mt-1 block text-xs">{t("reasonForm.noteHint")}</span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={pending} className={DANGER}>
            {submit}
          </button>
          {state.error && (
            <span role="alert" className="text-danger text-sm">
              {t(`errors.${state.error}`)}
            </span>
          )}
        </div>
      </form>
    </details>
  );
}
