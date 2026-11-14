"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { BUTTON_PRIMARY } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { safeRedirectPath } from "@/lib/safe-redirect";

type Method = "totp" | "backup";
type ErrorKey =
  "invalidCode" | "invalidBackupCode" | "challengeExpired" | "accountLocked" | "twoFactorFailed";

/** Better Auth two-factor error codes -> keys of the "Auth" namespace. */
function errorKey(code: string | undefined): ErrorKey {
  switch (code) {
    case "INVALID_CODE":
      return "invalidCode";
    case "INVALID_BACKUP_CODE":
      return "invalidBackupCode";
    // No pending sign-in (cookie gone after 10 min) or too many wrong codes: start over.
    case "INVALID_TWO_FACTOR_COOKIE":
    case "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE":
      return "challengeExpired";
    case "ACCOUNT_TEMPORARILY_LOCKED":
      return "accountLocked";
    default:
      return "twoFactorFailed";
  }
}

/** Second sign-in step: 6-digit code from the authenticator app, or a backup code. */
export function TwoFactorForm() {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const searchParams = useSearchParams();
  const destination = safeRedirectPath(searchParams.get("next"), `/${locale}/account`);
  const [method, setMethod] = useState<Method>("totp");
  const [error, setError] = useState<ErrorKey | null>(null);
  const [sending, setSending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const code = String(form.get("code") ?? "").replace(/\s/g, "");
    const trustDevice = form.get("trustDevice") === "on";
    if (!code) return setError(method === "totp" ? "invalidCode" : "invalidBackupCode");
    setError(null);
    setSending(true);
    const { error: failure } =
      method === "totp"
        ? await authClient.twoFactor.verifyTotp({ code, trustDevice })
        : await authClient.twoFactor.verifyBackupCode({ code, trustDevice });
    if (failure) {
      setSending(false);
      return setError(errorKey(failure.code));
    }
    // A full page load, not router.push: links prefetched while signed out (footer, tab bar)
    // hold a cached "go to sign-in" redirect that a client navigation would replay.
    // `destination` is a same-site path already (safeRedirectPath).
    window.location.assign(destination);
  }

  function switchMethod() {
    setMethod((m) => (m === "totp" ? "backup" : "totp"));
    setError(null);
  }

  const restart = error === "challengeExpired" || error === "accountLocked";

  return (
    <form onSubmit={onSubmit} className="max-w-sm space-y-4" noValidate>
      <p>{t(method === "totp" ? "twoFactorIntro" : "twoFactorBackupIntro")}</p>
      <label className="block space-y-1">
        <span>{t(method === "totp" ? "twoFactorCode" : "twoFactorBackupCode")}</span>
        <input
          key={method}
          name="code"
          required
          autoFocus
          autoComplete="one-time-code"
          {...(method === "totp"
            ? { inputMode: "numeric" as const, pattern: "[0-9 ]*", maxLength: 7 }
            : { maxLength: 20, spellCheck: false })}
          className="border-field bg-field-background rounded-control w-full border px-3 py-2 font-mono tracking-widest"
        />
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" name="trustDevice" className="size-4" />
        <span>{t("trustDevice")}</span>
      </label>
      <p className="text-muted text-sm">{t("trustDeviceHint")}</p>

      {error && (
        <p role="alert" className="text-danger text-sm">
          {t(error)}
        </p>
      )}
      {restart && (
        <Link
          href={`/sign-in?next=${encodeURIComponent(destination)}`}
          className="text-link block text-sm underline"
        >
          {t("backToSignIn")}
        </Link>
      )}

      <button type="submit" disabled={sending} className={`${BUTTON_PRIMARY} w-full`}>
        {t("twoFactorSubmit")}
      </button>
      <button type="button" onClick={switchMethod} className="text-link text-sm underline">
        {t(method === "totp" ? "useBackupCode" : "useAuthenticator")}
      </button>
    </form>
  );
}
