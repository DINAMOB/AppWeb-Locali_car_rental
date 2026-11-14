"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { BUTTON_PRIMARY } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";

/**
 * Asks Better Auth to email a reset link. The confirmation is the same whether or not
 * the address has an account, so the form cannot be used to find out who is a customer.
 */
export function ForgotPasswordForm() {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState("sending");
    const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
    // The link in the email goes through /api/auth/reset-password/<token>, then here.
    const { error } = await authClient.requestPasswordReset({
      email,
      redirectTo: `/${locale}/reset-password`,
    });
    // Only a technical failure (rate limit, network) is shown; an unknown email is not.
    setState(error && error.status !== 400 ? "failed" : "sent");
  }

  if (state === "sent") {
    return (
      <div className="max-w-sm space-y-4">
        <p role="status" className="bg-surface rounded-card p-3">
          {t("forgotSent")}
        </p>
        <Link href="/sign-in" className="text-link underline">
          {t("backToSignIn")}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="max-w-sm space-y-4">
      <p>{t("forgotIntro")}</p>
      <label className="block space-y-1">
        <span>{t("email")}</span>
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          className="border-field bg-field-background rounded-control w-full border px-3 py-2"
        />
      </label>
      {state === "failed" && (
        <p role="alert" className="text-danger text-sm">
          {t("requestFailed")}
        </p>
      )}
      <button type="submit" disabled={state === "sending"} className={`${BUTTON_PRIMARY} w-full`}>
        {t("forgotSubmit")}
      </button>
      <Link href="/sign-in" className="text-link block text-sm underline">
        {t("backToSignIn")}
      </Link>
    </form>
  );
}
