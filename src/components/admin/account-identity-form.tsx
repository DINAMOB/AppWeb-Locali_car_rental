"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useRef } from "react";
import { Field } from "@/components/field";
import { BUTTON_SECONDARY, FIELD_CONTROL } from "@/components/ui";
import { useFieldError } from "@/lib/form-errors";
import type { AdminFormState } from "@/lib/admin-action";

/** Name and email of a team member, corrected by the developer (updateIdentityAction). */
export function AccountIdentityForm({
  action,
  name,
  email,
}: {
  action: (state: AdminFormState, formData: FormData) => Promise<AdminFormState>;
  name: string;
  email: string;
}) {
  const t = useTranslations("Admin.account");
  const te = useTranslations("Admin.errors");
  const [state, formAction, pending] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null);
  useFieldError(form, state, { emailTaken: "email" });
  return (
    // Submitted by hand: a refused form keeps what was typed (React empties a form action).
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
      className="grid gap-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,20rem)_auto] sm:items-end"
    >
      <Field label={t("name")}>
        <input
          name="name"
          required
          maxLength={100}
          autoComplete="off"
          defaultValue={name}
          className={FIELD_CONTROL}
        />
      </Field>
      <Field label={t("email")}>
        <input
          name="email"
          type="email"
          required
          autoComplete="off"
          spellCheck={false}
          defaultValue={email}
          className={FIELD_CONTROL}
        />
      </Field>
      <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_SECONDARY}>
        {t("save")}
      </button>
      <p role="alert" className="text-danger text-sm empty:hidden sm:col-span-3">
        {state.error && te(state.error)}
      </p>
      <p role="status" className="text-success text-sm font-medium empty:hidden sm:col-span-3">
        {state.done && !pending && t("saved")}
      </p>
    </form>
  );
}
