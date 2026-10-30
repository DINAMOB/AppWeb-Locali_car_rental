"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { BUTTON_PRIMARY } from "@/components/ui";
import type { AdminActionState } from "@/lib/admin-action";

const SECONDARY =
  "rounded-control border-field bg-field-background inline-flex min-h-12 items-center justify-center px-4 text-sm disabled:cursor-not-allowed disabled:opacity-50";
const DANGER = `${SECONDARY} text-danger`;

/**
 * One-click back office action (a Server Action already bound to its target in the page),
 * with an optional confirmation and the refusal shown next to the button. The action itself
 * re-checks the admin role and the current state.
 */
export function ActionButton({
  action,
  label,
  confirm,
  variant = "secondary",
}: {
  action: () => Promise<AdminActionState>;
  label: string;
  /** Question asked before an action that cannot be undone. */
  confirm?: string;
  variant?: "primary" | "secondary" | "danger";
}) {
  const t = useTranslations("Admin");
  const [state, run, pending] = useActionState<AdminActionState>(() => action(), {});
  return (
    <form
      action={run}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
      className="inline-flex flex-wrap items-center gap-3"
    >
      <button
        type="submit"
        disabled={pending}
        className={
          variant === "primary" ? BUTTON_PRIMARY : variant === "danger" ? DANGER : SECONDARY
        }
      >
        {label}
      </button>
      {state.error && (
        <span role="alert" className="text-danger text-sm">
          {t(`errors.${state.error}`)}
        </span>
      )}
    </form>
  );
}
