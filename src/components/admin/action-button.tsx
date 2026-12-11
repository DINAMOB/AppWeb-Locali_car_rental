"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { BUTTON_DANGER, BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/components/ui";
import type { AdminFormState } from "@/lib/admin-action";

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
  doneLabel,
  small = false,
}: {
  action: () => Promise<AdminFormState>;
  label: string;
  /** Question asked before an action that cannot be undone. Always set one with "danger". */
  confirm?: string;
  variant?: "primary" | "secondary" | "danger";
  /** Shown once the action succeeded, when it has no other visible effect (email sent…). */
  doneLabel?: string;
  /** Lower and narrower, for a row of actions at the foot of a card. */
  small?: boolean;
}) {
  const t = useTranslations("Admin");
  const [state, run, pending] = useActionState<AdminFormState>(() => action(), {});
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
        aria-busy={pending}
        className={`${
          variant === "primary"
            ? BUTTON_PRIMARY
            : variant === "danger"
              ? BUTTON_DANGER
              : BUTTON_SECONDARY
        } ${small ? "!min-h-10 !px-3" : ""}`}
      >
        {pending ? t("working") : label}
      </button>
      {state.error && (
        <span role="alert" className="text-danger text-sm">
          {t(`errors.${state.error}`)}
        </span>
      )}
      {state.done && doneLabel && !pending && (
        <span role="status" className="text-sm font-medium">
          {doneLabel}
        </span>
      )}
    </form>
  );
}
