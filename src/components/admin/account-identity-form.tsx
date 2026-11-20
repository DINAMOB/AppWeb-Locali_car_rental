"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState } from "react";
import { BUTTON_SECONDARY, INFO_TERM } from "@/components/ui";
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
  return (
    // Submitted by hand: a refused form keeps what was typed (React empties a form action).
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
      className="grid gap-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,20rem)_auto] sm:items-end"
    >
      <label className="block space-y-1">
        <span className={INFO_TERM}>{t("name")}</span>
        <input
          name="name"
          required
          maxLength={100}
          autoComplete="off"
          defaultValue={name}
          className="border-field bg-field-background rounded-card w-full border px-3 py-2"
        />
      </label>
      <label className="block space-y-1">
        <span className={INFO_TERM}>{t("email")}</span>
        <input
          name="email"
          type="email"
          required
          autoComplete="off"
          spellCheck={false}
          defaultValue={email}
          className="border-field bg-field-background rounded-card w-full border px-3 py-2"
        />
      </label>
      <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_SECONDARY}>
        {t("save")}
      </button>
      <p role="alert" className="text-danger text-sm empty:hidden sm:col-span-3">
        {state.error && te(state.error)}
      </p>
      <p role="status" className="text-sm font-medium empty:hidden sm:col-span-3">
        {state.done && !pending && t("saved")}
      </p>
    </form>
  );
}
