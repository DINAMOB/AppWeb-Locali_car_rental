"use client";

import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { PasswordField } from "@/components/auth/password-field";
import { BUTTON_PRIMARY } from "@/components/ui";
import { Link, useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";

const MIN_LENGTH = 8; // Better Auth's minPasswordLength, also the sign-up rule

/** Landing page of the reset link: Better Auth adds ?token=… or ?error=INVALID_TOKEN. */
export function ResetPasswordForm() {
  const t = useTranslations("Auth");
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [error, setError] = useState<"passwordTooShort" | "resetInvalid" | null>(null);
  const [sending, setSending] = useState(false);

  if (!token || searchParams.get("error")) {
    return (
      <div className="max-w-sm space-y-4">
        <p role="alert" className="text-danger">
          {t("resetInvalid")}
        </p>
        <Link href="/forgot-password" className="text-link underline">
          {t("resetAgain")}
        </Link>
      </div>
    );
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const newPassword = String(new FormData(e.currentTarget).get("password") ?? "");
    if (newPassword.length < MIN_LENGTH) return setError("passwordTooShort");
    setSending(true);
    const result = await authClient.resetPassword({ newPassword, token: token! });
    setSending(false);
    // Expired or already used token: the only failure left once the length is valid.
    if (result.error) return setError("resetInvalid");
    router.push("/sign-in?reset=done");
  }

  return (
    <form onSubmit={onSubmit} className="max-w-sm space-y-4" noValidate>
      <PasswordField
        name="password"
        label={t("newPassword")}
        autoComplete="new-password"
        below={<p className="text-muted text-sm">{t("passwordHint")}</p>}
      />
      {error && (
        <p role="alert" className="text-danger text-sm">
          {t(error)}
        </p>
      )}
      {/* An expired link cannot be fixed on this page: the way to a new one. */}
      {error === "resetInvalid" && (
        <Link href="/forgot-password" className="text-link block w-fit py-1 text-sm underline">
          {t("resetAgain")}
        </Link>
      )}
      <button
        type="submit"
        disabled={sending}
        aria-busy={sending}
        className={`${BUTTON_PRIMARY} w-full`}
      >
        {sending ? t("submitting") : t("resetSubmit")}
      </button>
    </form>
  );
}
