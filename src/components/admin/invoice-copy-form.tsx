"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef } from "react";
import { Field } from "@/components/field";
import { BUTTON_SECONDARY, FIELD_CONTROL } from "@/components/ui";
import type { AdminFormState } from "@/lib/admin-action";
import { useFieldError } from "@/lib/form-errors";

/** Sends the current invoice to other addresses (accountant, employer…), each its own email. */
export function InvoiceCopyForm({
  action,
}: {
  action: (prev: AdminFormState, formData: FormData) => Promise<AdminFormState>;
}) {
  const t = useTranslations("Admin");
  const [state, run, pending] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null);
  useFieldError(form, state, { invalidCopies: "copies" });
  useEffect(() => {
    if (state.done) form.current?.reset();
  }, [state]);
  return (
    <form
      ref={form}
      // Not <form action>: React would empty the field after a refusal.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => run(data));
      }}
      className="flex flex-wrap items-center gap-3"
    >
      <Field label={t("invoiceCopy.label")} className="min-w-60 flex-1">
        <input
          name="copies"
          type="text"
          inputMode="email"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          required
          placeholder={t("invoiceCopy.example")}
          className={FIELD_CONTROL}
        />
      </Field>
      <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_SECONDARY}>
        {pending ? t("working") : t("invoiceCopy.submit")}
      </button>
      <p role="alert" className="text-danger w-full text-sm empty:hidden">
        {state.error && t(`errors.${state.error}`)}
      </p>
      <p role="status" className="w-full text-sm font-medium empty:hidden">
        {state.done && !pending && t("invoiceCopy.done")}
      </p>
    </form>
  );
}
