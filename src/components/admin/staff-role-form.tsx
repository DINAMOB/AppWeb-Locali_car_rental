"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef } from "react";
import { Field } from "@/components/field";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_CONTROL, INFO_TERM } from "@/components/ui";
import { useFieldError } from "@/lib/form-errors";
import type { AdminFormState } from "@/lib/admin-action";
import { ADMIN_PERMISSIONS, STAFF_ROLE_NAME_MAX, type AdminPermission } from "@/server/roles";

/**
 * A staff role: its name and the areas it opens. Without `role`, the form creates one and
 * empties itself once saved; with it, it edits that role.
 */
export function StaffRoleForm({
  action,
  role,
}: {
  action: (state: AdminFormState, formData: FormData) => Promise<AdminFormState>;
  role?: { name: string; permissions: AdminPermission[] };
}) {
  const t = useTranslations("Admin.staffRoles");
  const tp = useTranslations("Admin.permission");
  const te = useTranslations("Admin.errors");
  const [state, formAction, pending] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.done && !role) form.current?.reset();
  }, [state, role]);
  useFieldError(form, state, { nameTaken: "name", invalidForm: "name" });
  return (
    // Submitted by hand: a refused form keeps what was typed (React empties a form action).
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
      className="space-y-4"
    >
      <Field label={t("name")} className="max-w-sm">
        <input
          name="name"
          required
          maxLength={STAFF_ROLE_NAME_MAX}
          defaultValue={role?.name}
          placeholder={role ? undefined : t("namePlaceholder")}
          className={FIELD_CONTROL}
        />
      </Field>
      <fieldset className="space-y-2">
        <legend className={`${INFO_TERM} mb-1`}>{t("rights")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {ADMIN_PERMISSIONS.map((p) => (
            <label
              key={p}
              className="rounded-control border-field bg-field-background has-checked:border-foreground flex min-h-11 items-center gap-2 border px-3 py-1.5 text-sm transition-colors"
            >
              <input
                type="checkbox"
                name="permission"
                value={p}
                defaultChecked={role?.permissions.includes(p)}
                className="accent-link size-6 shrink-0"
              />
              {tp(p)}
            </label>
          ))}
        </div>
      </fieldset>
      <p role="alert" className="text-danger empty:hidden">
        {state.error && te(state.error)}
      </p>
      <p role="status" className="text-success font-medium empty:hidden">
        {state.done && !pending && t(role ? "saved" : "created")}
      </p>
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className={role ? BUTTON_SECONDARY : BUTTON_PRIMARY}
      >
        {t(role ? "save" : "create")}
      </button>
    </form>
  );
}
