"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Field } from "@/components/field";
import { BUTTON_PRIMARY, FIELD_CONTROL, FIELD_PICKER } from "@/components/ui";
import type { AdminFormState } from "@/lib/admin-action";
import { CALENDAR_ROLES } from "@/lib/calendar-access";

/**
 * A Google address, and for the owner the right given (D43): staff ask for the fleet calendar,
 * the owner shares it.
 */
export function CalendarAccessForm({
  action,
  defaultEmail = "",
  withRole = false,
  submitLabel,
  doneLabel,
}: {
  action: (prev: AdminFormState, formData: FormData) => Promise<AdminFormState>;
  defaultEmail?: string;
  withRole?: boolean;
  submitLabel: string;
  doneLabel: string;
}) {
  const t = useTranslations("CalendarAccess");
  const ta = useTranslations("Admin");
  const [state, run, pending] = useActionState(action, {});
  return (
    <form action={run} className="max-w-2xl space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <Field label={t("email")}>
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            defaultValue={defaultEmail}
            className={FIELD_CONTROL}
          />
        </Field>
        {withRole && (
          <Field label={t("role")}>
            <select name="role" defaultValue="reader" className={FIELD_PICKER}>
              {CALENDAR_ROLES.map((role) => (
                <option key={role} value={role}>
                  {t(`roles.${role}`)}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_PRIMARY}>
          {pending ? ta("working") : submitLabel}
        </button>
        {state.error && (
          <span role="alert" className="text-danger text-sm">
            {ta(`errors.${state.error}`)}
          </span>
        )}
        {state.done && !pending && (
          <span role="status" className="text-sm font-medium">
            {doneLabel}
          </span>
        )}
      </div>
    </form>
  );
}
