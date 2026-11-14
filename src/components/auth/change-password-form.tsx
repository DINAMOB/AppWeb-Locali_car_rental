"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { PasswordField } from "@/components/auth/password-field";
import { BUTTON_PRIMARY } from "@/components/ui";
import { authClient } from "@/lib/auth-client";

const MIN_LENGTH = 8; // Better Auth's minPasswordLength, also the sign-up rule

type State = "idle" | "sending" | "done" | "wrongPassword" | "passwordTooShort" | "failed";

/**
 * Changes the password of the signed-in user, who types the current one. Other devices are signed
 * out (a stolen session ends there) and an email warns the owner (src/lib/auth.ts).
 * An account without a password (made by the agency, or with Google) gets a link to choose one.
 */
export function ChangePasswordForm({
  email,
  hasPassword,
}: {
  email: string;
  hasPassword: boolean;
}) {
  const t = useTranslations("Account.changePassword");
  const ta = useTranslations("Auth");
  const locale = useLocale();
  const [state, setState] = useState<State>("idle");
  const [linkState, setLinkState] = useState<"idle" | "sending" | "sent" | "failed">("idle");

  if (!hasPassword) {
    return (
      <div className="space-y-2">
        <p className="text-sm">{t("noPassword")}</p>
        {linkState === "sent" ? (
          <p role="status">{t("linkSent")}</p>
        ) : (
          <button
            type="button"
            disabled={linkState === "sending"}
            onClick={async () => {
              setLinkState("sending");
              const { error } = await authClient.requestPasswordReset({
                email,
                redirectTo: `/${locale}/reset-password`,
              });
              setLinkState(error ? "failed" : "sent");
            }}
            className="text-link underline disabled:cursor-wait"
          >
            {t("sendLink")}
          </button>
        )}
        {linkState === "failed" && (
          <p role="alert" className="text-danger text-sm">
            {ta("requestFailed")}
          </p>
        )}
      </div>
    );
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get("currentPassword") ?? "");
    const newPassword = String(data.get("newPassword") ?? "");
    if (newPassword.length < MIN_LENGTH) return setState("passwordTooShort");
    setState("sending");
    const { error } = await authClient.changePassword({
      currentPassword,
      newPassword,
      revokeOtherSessions: true,
    });
    if (error) return setState(error.code === "INVALID_PASSWORD" ? "wrongPassword" : "failed");
    form.reset();
    setState("done");
  }

  const errorKey =
    state === "wrongPassword" || state === "passwordTooShort" || state === "failed" ? state : null;

  return (
    <form onSubmit={onSubmit} className="max-w-sm space-y-4" noValidate>
      <PasswordField
        name="currentPassword"
        label={t("current")}
        autoComplete="current-password"
        required
      />
      <PasswordField
        name="newPassword"
        label={ta("newPassword")}
        autoComplete="new-password"
        required
        below={<p className="text-muted text-sm">{ta("passwordHint")}</p>}
      />
      {errorKey && (
        <p role="alert" className="text-danger text-sm">
          {t(`errors.${errorKey}`)}
        </p>
      )}
      {state === "done" && <p role="status">{t("done")}</p>}
      <button type="submit" disabled={state === "sending"} className={BUTTON_PRIMARY}>
        {t("submit")}
      </button>
    </form>
  );
}
