"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { PasswordField } from "@/components/auth/password-field";
import { QrCode } from "@/components/qr-code";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, SECTION_TITLE } from "@/components/ui";
import { Link, useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";

type Step =
  | { name: "idle" }
  | { name: "enablePassword" }
  | { name: "enableEmail"; sent: boolean }
  | { name: "enableVerify"; totpURI: string; backupCodes: string[] }
  | { name: "showCodes"; backupCodes: string[] }
  | { name: "disable" }
  | { name: "regenerate" };

type ErrorKey = "wrongPassword" | "invalidCode" | "invalidEmailCode" | "failed";

/** Better Auth error codes -> keys of Security.errors. */
const errorKey = (code: string | undefined): ErrorKey =>
  code === "INVALID_PASSWORD"
    ? "wrongPassword"
    : code === "INVALID_CODE" || code === "INVALID_OTP" || code === "OTP_HAS_EXPIRED"
      ? "invalidCode"
      : "failed";

/** "JBSWY3DPEHPK3PXP" -> "JBSW Y3DP EHPK 3PXP": easier to type into an app by hand. */
const groupBy4 = (secret: string) => secret.match(/.{1,4}/g)?.join(" ") ?? secret;

const secretOf = (totpURI: string) => new URL(totpURI).searchParams.get("secret") ?? "";

/** The typed password, or undefined for an account without one (allowPasswordless). */
const passwordOf = (e: React.FormEvent<HTMLFormElement>) =>
  String(new FormData(e.currentTarget).get("password") ?? "") || undefined;

/**
 * Two-factor authentication of the signed-in user: authenticator app (TOTP + backup codes) or a
 * code by email. By email it turns on only once a code sent there has been typed back.
 */
export function SecuritySettings({
  enabled,
  admin,
  emailCodeEnabled,
  hasPassword,
}: {
  enabled: boolean;
  admin: boolean;
  emailCodeEnabled: boolean;
  /**
   * False for an account made with Google or by the agency: no password to confirm with, the
   * session alone is enough (twoFactor allowPasswordless, src/lib/auth.ts).
   */
  hasPassword: boolean;
}) {
  const t = useTranslations("Security");
  const ta = useTranslations("Auth");
  const router = useRouter();
  const [isEnabled, setIsEnabled] = useState(enabled);
  const [step, setStep] = useState<Step>({ name: "idle" });
  const [error, setError] = useState<ErrorKey | null>(null);
  const [sending, setSending] = useState(false);

  function go(next: Step) {
    setError(null);
    setStep(next);
  }

  /** Runs a Better Auth call; returns its data, or null after showing the error. */
  async function run<T>(call: Promise<{ data: T | null; error: { code?: string } | null }>) {
    setError(null);
    setSending(true);
    const { data, error: failure } = await call;
    setSending(false);
    if (failure || !data) {
      setError(errorKey(failure?.code));
      return null;
    }
    return data;
  }

  async function startEnable(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = await run(authClient.twoFactor.enable({ password: passwordOf(e) }));
    if (data && "totpURI" in data) {
      go({ name: "enableVerify", totpURI: data.totpURI, backupCodes: data.backupCodes });
    }
  }

  async function verify(e: React.FormEvent<HTMLFormElement>, backupCodes: string[]) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code") ?? "").replace(/\s/g, "");
    if (!code) return setError("invalidCode");
    if (!(await run(authClient.twoFactor.verifyTotp({ code })))) return;
    setIsEnabled(true);
    go({ name: "showCodes", backupCodes });
    router.refresh();
  }

  async function sendEmailCode() {
    if (!(await run(authClient.twoFactor.sendOtp()))) return;
    go({ name: "enableEmail", sent: true });
  }

  async function verifyEmailCode(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code") ?? "").replace(/\s/g, "");
    if (!code) return setError("invalidEmailCode");
    if (!(await run(authClient.twoFactor.verifyOtp({ code })))) {
      // The app's hint (check the phone's clock) means nothing for a code received by email.
      return setError((current) => (current === "invalidCode" ? "invalidEmailCode" : current));
    }
    setIsEnabled(true);
    go({ name: "idle" });
    router.refresh();
  }

  async function disable(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!(await run(authClient.twoFactor.disable({ password: passwordOf(e) })))) return;
    setIsEnabled(false);
    go({ name: "idle" });
    router.refresh();
  }

  async function regenerate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = await run(authClient.twoFactor.generateBackupCodes({ password: passwordOf(e) }));
    if (data) go({ name: "showCodes", backupCodes: data.backupCodes });
  }

  const errorLine = error && (
    <p role="alert" className="text-danger text-sm">
      {t(`errors.${error}`)}
    </p>
  );
  const cancel = (
    <button type="button" onClick={() => go({ name: "idle" })} className="text-link underline">
      {t("cancel")}
    </button>
  );
  const passwordForm = (
    onSubmit: (e: React.FormEvent<HTMLFormElement>) => void,
    submit: string,
    hint: string,
  ) => (
    <form onSubmit={onSubmit} className="max-w-sm space-y-4" noValidate>
      <p>{hint}</p>
      {hasPassword && (
        <PasswordField name="password" label={ta("password")} autoComplete="current-password" />
      )}
      {errorLine}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={sending} className={BUTTON_PRIMARY}>
          {submit}
        </button>
        {cancel}
      </div>
    </form>
  );

  // On or off: the card's title and pill say it (security page), no third mention here.
  return (
    <div className="space-y-6">
      {step.name === "idle" && (
        <div className="flex flex-wrap gap-4">
          {isEnabled ? (
            <>
              <button
                type="button"
                onClick={() => go({ name: "regenerate" })}
                className="text-link text-left underline"
              >
                {t("regenerate")}
              </button>
              <button
                type="button"
                onClick={() => go({ name: "disable" })}
                className="text-danger underline"
              >
                {t("disable")}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => go({ name: "enablePassword" })}
                className={BUTTON_PRIMARY}
              >
                {t("enableApp")}
              </button>
              {emailCodeEnabled && (
                <button
                  type="button"
                  onClick={() => go({ name: "enableEmail", sent: false })}
                  className={BUTTON_SECONDARY}
                >
                  {t("enableEmail")}
                </button>
              )}
            </>
          )}
        </div>
      )}

      {step.name === "enableEmail" && (
        <div className="max-w-sm space-y-4">
          <p>{t("emailIntro")}</p>
          {step.sent ? (
            <form onSubmit={verifyEmailCode} className="space-y-4" noValidate>
              <p role="status" className="text-sm">
                {t("emailSent")}
              </p>
              <label className="block space-y-1">
                <span>{t("firstCode")}</span>
                <input
                  name="code"
                  required
                  autoFocus
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9 ]*"
                  maxLength={7}
                  className="border-field bg-field-background rounded-card w-full max-w-48 border px-3 py-2 font-mono tracking-widest"
                />
              </label>
              {errorLine}
              <div className="flex flex-wrap items-center gap-4">
                <button type="submit" disabled={sending} className={BUTTON_PRIMARY}>
                  {t("activate")}
                </button>
                <button
                  type="button"
                  onClick={sendEmailCode}
                  disabled={sending}
                  className="text-link underline"
                >
                  {t("resendCode")}
                </button>
                {cancel}
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              {errorLine}
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={sendEmailCode}
                  disabled={sending}
                  className={BUTTON_PRIMARY}
                >
                  {t("sendCode")}
                </button>
                {cancel}
              </div>
            </div>
          )}
        </div>
      )}

      {step.name === "enablePassword" &&
        passwordForm(startEnable, t("continue"), t("confirmPassword"))}

      {step.name === "enableVerify" && (
        <form
          onSubmit={(e) => verify(e, step.backupCodes)}
          className="max-w-xl space-y-4"
          noValidate
        >
          <ol className="list-decimal space-y-4 pl-5">
            <li className="space-y-3">
              <p>{t("addKey")}</p>
              <QrCode value={step.totpURI} label={t("qrLabel")} />
              <p className="text-muted text-sm">{t("appsHint")}</p>
              {/* On the phone itself a QR code cannot be scanned: the otpauth link opens the
                  code app directly (iPhone: Passwords app). */}
              <a href={step.totpURI} className="text-link block w-fit py-1 text-sm underline">
                {t("openInApp")}
              </a>
              <p className="text-sm">{t("manualKey")}</p>
              <p className="bg-surface rounded-card p-3 font-mono text-lg tracking-wider break-all">
                {groupBy4(secretOf(step.totpURI))}
              </p>
              <p className="text-muted text-sm">{t("keyDetails")}</p>
            </li>
            <li className="space-y-2">
              <label className="block space-y-1">
                <span>{t("firstCode")}</span>
                <input
                  name="code"
                  required
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9 ]*"
                  maxLength={7}
                  className="border-field bg-field-background rounded-card w-full max-w-48 border px-3 py-2 font-mono tracking-widest"
                />
              </label>
            </li>
          </ol>
          {errorLine}
          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" disabled={sending} className={BUTTON_PRIMARY}>
              {t("activate")}
            </button>
            {cancel}
          </div>
        </form>
      )}

      {step.name === "showCodes" && (
        <div className="max-w-xl space-y-4">
          <h2 className={SECTION_TITLE}>{t("backupCodesTitle")}</h2>
          <p>{t("backupCodesHint")}</p>
          <ul className="bg-surface rounded-card grid grid-cols-2 gap-2 p-3 font-mono">
            {step.backupCodes.map((code) => (
              <li key={code}>{code}</li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => go({ name: "idle" })} className={BUTTON_PRIMARY}>
              {t("codesSaved")}
            </button>
            {admin && (
              <Link href="/admin" className="text-link underline">
                {t("toAdmin")}
              </Link>
            )}
          </div>
        </div>
      )}

      {step.name === "disable" && passwordForm(disable, t("disable"), t("disableHint"))}

      {step.name === "regenerate" && passwordForm(regenerate, t("regenerate"), t("regenerateHint"))}
    </div>
  );
}
