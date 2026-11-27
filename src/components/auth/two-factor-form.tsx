"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { authClient, landingPath } from "@/lib/auth-client";
import { safeRedirectPath } from "@/lib/safe-redirect";

type Method = "totp" | "email" | "backup";
type ErrorKey =
  | "invalidCode"
  | "invalidEmailCode"
  | "invalidBackupCode"
  | "challengeExpired"
  | "accountLocked"
  | "twoFactorFailed"
  | "codeNotSent";

/** Better Auth two-factor error codes -> keys of the "Auth" namespace. */
function errorKey(code: string | undefined): ErrorKey {
  switch (code) {
    case "INVALID_CODE":
    case "INVALID_OTP":
    case "OTP_HAS_EXPIRED":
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

/**
 * Second sign-in step: 6-digit code from the authenticator app, a code sent by email (when the
 * site can send email), or a backup code.
 */
export function TwoFactorForm({ emailCodeEnabled }: { emailCodeEnabled: boolean }) {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const searchParams = useSearchParams();
  // "" when the sign-in had no ?next=: the person then lands on their home (homePath).
  const requested = safeRedirectPath(searchParams.get("next"), "");
  // The sign-in answer said which method the account uses (twoFactorPath): open on it. An
  // account with email codes only has no authenticator app: that choice is not offered.
  const emailOnly = searchParams.get("method") === "email" && emailCodeEnabled;
  const [method, setMethod] = useState<Method>(emailOnly ? "email" : "totp");
  const [emailSent, setEmailSent] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [sending, setSending] = useState(false);

  function choose(next: Method) {
    setMethod(next);
    setError(null);
  }

  async function sendEmailCode() {
    setError(null);
    setSending(true);
    const { error: failure } = await authClient.twoFactor.sendOtp();
    setSending(false);
    if (failure) return setError(failure.code ? errorKey(failure.code) : "codeNotSent");
    setEmailSent(true);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const code = String(form.get("code") ?? "").replace(/\s/g, "");
    const trustDevice = form.get("trustDevice") === "on";
    const wrongCode =
      method === "backup" ? "invalidBackupCode" : method === "email" ? "invalidEmailCode" : null;
    if (!code) return setError(wrongCode ?? "invalidCode");
    setError(null);
    setSending(true);
    const { data, error: failure } =
      method === "totp"
        ? await authClient.twoFactor.verifyTotp({ code, trustDevice })
        : method === "email"
          ? await authClient.twoFactor.verifyOtp({ code, trustDevice })
          : await authClient.twoFactor.verifyBackupCode({ code, trustDevice });
    if (failure) {
      setSending(false);
      const key = errorKey(failure.code);
      // The app's hint (check the phone's clock) means nothing for a code received by email.
      return setError(key === "invalidCode" && wrongCode ? wrongCode : key);
    }
    // A full page load, not router.push: links prefetched while signed out (footer, tab bar)
    // hold a cached "go to sign-in" redirect that a client navigation would replay.
    // Same-site paths only (safeRedirectPath, homePath). Staff land in the back office.
    const user = (data as { user?: unknown } | null)?.user;
    window.location.assign(landingPath(requested, locale, user));
  }

  const restart = error === "challengeExpired" || error === "accountLocked";
  const others = (["totp", "email", "backup"] as const).filter(
    (m) => m !== method && (m !== "email" || emailCodeEnabled) && (m !== "totp" || !emailOnly),
  );
  const switchLabel = {
    totp: "useAuthenticator",
    email: "useEmailCode",
    backup: "useBackupCode",
  } as const;
  const intro = {
    totp: "twoFactorIntro",
    email: "twoFactorEmailIntro",
    backup: "twoFactorBackupIntro",
  } as const;
  // By email, the code field only shows once a code has been sent.
  const askCode = method !== "email" || emailSent;

  return (
    <div className="max-w-sm space-y-4">
      <p>{t(intro[method])}</p>

      {method === "email" && !emailSent && (
        <button
          type="button"
          onClick={sendEmailCode}
          disabled={sending}
          className={`${BUTTON_SECONDARY} w-full`}
        >
          {sending ? t("submitting") : t("sendEmailCode")}
        </button>
      )}

      {askCode && (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {method === "email" && (
            <p role="status" className="text-sm">
              {t("emailCodeSent")}{" "}
              <button
                type="button"
                onClick={sendEmailCode}
                disabled={sending}
                className="text-link underline"
              >
                {t("resendEmailCode")}
              </button>
            </p>
          )}
          <label className="block space-y-1">
            <span>{t(method === "backup" ? "twoFactorBackupCode" : "twoFactorCode")}</span>
            <input
              key={method}
              name="code"
              required
              autoFocus
              autoComplete="one-time-code"
              {...(method === "backup"
                ? { maxLength: 20, spellCheck: false }
                : { inputMode: "numeric" as const, pattern: "[0-9 ]*", maxLength: 7 })}
              className="border-field bg-field-background rounded-card w-full border px-3 py-2 font-mono tracking-widest"
            />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="trustDevice" className="accent-link size-6 shrink-0" />
            <span>{t("trustDevice")}</span>
          </label>
          <p className="text-muted text-sm">{t("trustDeviceHint")}</p>
          <button
            type="submit"
            disabled={sending}
            aria-busy={sending}
            className={`${BUTTON_PRIMARY} w-full`}
          >
            {sending ? t("submitting") : t("twoFactorSubmit")}
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="text-danger text-sm">
          {t(error)}
        </p>
      )}
      <ul className="space-y-1 border-t pt-3">
        {others.map((m) => (
          <li key={m}>
            <button type="button" onClick={() => choose(m)} className="text-link text-sm underline">
              {t(switchLabel[m])}
            </button>
          </li>
        ))}
        {/* Always there: the pending sign-in lasts 10 minutes, or it was another account. */}
        <li>
          <Link
            href={requested ? `/sign-in?next=${encodeURIComponent(requested)}` : "/sign-in"}
            className={`text-link text-sm underline ${restart ? "font-semibold" : ""}`}
          >
            {t("backToSignIn")}
          </Link>
        </li>
      </ul>
    </div>
  );
}
