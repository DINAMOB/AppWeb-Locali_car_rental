"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useId, useRef } from "react";
import { Field } from "@/components/field";
import { BUTTON_DANGER, FIELD_CONTROL } from "@/components/ui";
import { useFieldError } from "@/lib/form-errors";
import { MAX_NOTE_LENGTH, type AdminActionState } from "@/lib/admin-action";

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
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  useFieldError(form, state, { noteRequired: "note" });
  return (
    <details className="group open:w-full">
      <summary
        className={`${BUTTON_DANGER} group-open:border-danger cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
      >
        {label}
      </summary>
      <form
        ref={form}
        // Not <form action>: React would empty the note after a refusal.
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          startTransition(() => run(formData));
        }}
        className="bg-surface rounded-card mt-3 max-w-xl space-y-4 p-4"
      >
        <Field label={t("reasonForm.reason")}>
          <select name="reason" required defaultValue="" className={FIELD_CONTROL}>
            <option value="" disabled>
              {t("reasonForm.choose")}
            </option>
            {reasons.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("reasonForm.note")} hint={t("reasonForm.noteHint")} hintId={`${id}-hint`}>
          <textarea
            name="note"
            rows={3}
            maxLength={MAX_NOTE_LENGTH}
            aria-describedby={`${id}-hint`}
            className={FIELD_CONTROL}
          />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_DANGER}>
            {pending ? t("working") : submit}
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
