"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { BUTTON_PRIMARY } from "@/components/ui";
import { authClient } from "@/lib/auth-client";

/**
 * Asks for a new email address. Nothing changes until the links are clicked: first from the
 * current address when it is verified, then from the new one (src/lib/auth.ts). The answer is the
 * same whether or not the new address already has an account, so nobody can probe customers.
 */
export function ChangeEmailForm({
  currentEmail,
  verified,
}: {
  currentEmail: string;
  verified: boolean;
}) {
  const t = useTranslations("Account.changeEmail");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "same" | "invalid" | "failed">(
    "idle",
  );

  if (state === "sent") {
    return <p role="status">{t(verified ? "sentToCurrent" : "sentToNew")}</p>;
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-link inline-flex min-h-11 items-center underline"
      >
        {t("start")}
      </button>
    );
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const newEmail = String(new FormData(e.currentTarget).get("newEmail") ?? "")
      .trim()
      .toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) return setState("invalid");
    if (newEmail === currentEmail.toLowerCase()) return setState("same");
    setState("sending");
    const { error } = await authClient.changeEmail({
      newEmail,
      callbackURL: `/${locale}/account/profile?emailChange=1`,
    });
    setState(error ? "failed" : "sent");
  }

  const errorKey = state === "same" || state === "invalid" || state === "failed" ? state : null;

  return (
    <form onSubmit={onSubmit} className="max-w-sm space-y-3" noValidate>
      <p className="text-sm">{t(verified ? "introVerified" : "introUnverified")}</p>
      <label className="block space-y-1">
        <span>{t("newEmail")}</span>
        <input
          name="newEmail"
          type="email"
          required
          autoComplete="email"
          className="border-field bg-field-background rounded-control w-full border px-3 py-2"
        />
      </label>
      {errorKey && (
        <p role="alert" className="text-danger text-sm">
          {t(`errors.${errorKey}`)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={state === "sending"} className={BUTTON_PRIMARY}>
          {t("submit")}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-link underline">
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}
