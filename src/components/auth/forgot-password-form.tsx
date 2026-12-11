"use client";

import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { BUTTON_PRIMARY, FIELD, FIELD_CONTROL, FIELD_LABEL } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";

/**
 * Asks Better Auth to email a reset link. The confirmation is the same whether or not
 * the address has an account, so the form cannot be used to find out who is a customer.
 */
export function ForgotPasswordForm() {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const errorId = useId();
  const [state, setState] = useState<"idle" | "sending" | "sent" | "invalid" | "failed">("idle");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
    // Checked here, like the sign-in form: the browser's own bubble is in its own language.
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setState("invalid");
    setState("sending");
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
    <form onSubmit={onSubmit} className="max-w-sm space-y-4" noValidate>
      <p>{t("forgotIntro")}</p>
      <div className="space-y-1">
        <label className={FIELD}>
          <span className={FIELD_LABEL}>{t("email")}</span>
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            spellCheck={false}
            aria-invalid={state === "invalid" ? true : undefined}
            aria-describedby={state === "invalid" ? errorId : undefined}
            className={FIELD_CONTROL}
          />
        </label>
        {state === "invalid" && (
          <p id={errorId} className="text-danger text-sm">
            {t("invalidEmail")}
          </p>
        )}
      </div>
      {state === "failed" && (
        <p role="alert" className="text-danger text-sm">
          {t("requestFailed")}
        </p>
      )}
      <button
        type="submit"
        disabled={state === "sending"}
        aria-busy={state === "sending"}
        className={`${BUTTON_PRIMARY} w-full`}
      >
        {state === "sending" ? t("submitting") : t("forgotSubmit")}
      </button>
      <Link href="/sign-in" className="text-link block w-fit py-1 text-sm underline">
        {t("backToSignIn")}
      </Link>
    </form>
  );
}
