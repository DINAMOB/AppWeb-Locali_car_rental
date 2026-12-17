"use client";

import { useTranslations } from "next-intl";
import { useActionState, type ReactNode } from "react";
import type { AdminFormState } from "@/lib/admin-action";

/**
 * Form of one admin's rights (admin/users): the fields come from the page, this frame says
 * whether the change was saved or why it was refused (the member left the team meanwhile, the
 * role was deleted…), never silent.
 */
export function PermissionsForm({
  action,
  className,
  children,
}: {
  action: (state: AdminFormState, formData: FormData) => Promise<AdminFormState>;
  className?: string;
  children: ReactNode;
}) {
  const te = useTranslations("Admin.errors");
  const t = useTranslations("Admin.team");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className={className}>
      {children}
      <p role="alert" className="text-danger empty:hidden">
        {state.error && te(state.error)}
      </p>
      <p role="status" className="text-success font-medium empty:hidden">
        {state.done && !pending && t("saved")}
      </p>
    </form>
  );
}
