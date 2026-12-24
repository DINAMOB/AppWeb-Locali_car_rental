"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { PasswordField } from "@/components/auth/password-field";
import { legalTags } from "@/components/legal-page";
import { BUTTON_PRIMARY, FIELD, FIELD_CONTROL, FIELD_LABEL } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { authClient, landingPath, needsSecondFactor, twoFactorPath } from "@/lib/auth-client";
import { isPlainPersonName, joinPersonName } from "@/lib/person-name";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { useLocationSearch } from "@/lib/use-location-search";

type Mode = "sign-in" | "sign-up";

// Error messages are translation keys, resolved at render time. Signing in only asks for a
// password: the 8-character rule is for choosing one, not a reason to refuse an attempt.
const schemaFor = (isSignUp: boolean) =>
  z
    .object({
      // Typed apart, kept as one name (joinPersonName, meeting of 2026-12-04).
      firstName: z.string().trim(),
      lastName: z.string().trim(),
      email: z.email("invalidEmail"),
      password: isSignUp
        ? z.string().min(8, "passwordTooShort")
        : z.string().min(1, "passwordRequired"),
    })
    .refine((v) => !isSignUp || v.firstName.length > 0, {
      message: "nameRequired",
      path: ["firstName"],
    })
    .refine((v) => !isSignUp || v.lastName.length > 0, {
      message: "nameRequired",
      path: ["lastName"],
    })
    .refine(
      (v) =>
        !isSignUp ||
        !v.firstName ||
        !v.lastName ||
        isPlainPersonName(joinPersonName(v.firstName, v.lastName)),
      { message: "nameInvalid", path: ["lastName"] },
    );
type Values = z.infer<ReturnType<typeof schemaFor>>;

/** ?error= codes Better Auth appends when Google sign-in fails. */
const googleErrorKey = (code: string | null) =>
  !code ? null : code === "account_not_linked" ? "googleAccountNotLinked" : "googleFailed";

export function AuthForm({ mode, googleEnabled }: { mode: Mode; googleEnabled: boolean }) {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const router = useRouter();
  // Read after hydration (no Suspense): the form is in the static HTML and shows at once.
  const searchParams = useLocationSearch();
  // Asked for by the page that sent the visitor here; "" when none (see homePath).
  const requested = safeRedirectPath(searchParams.get("next"), "");
  const destination = requested || `/${locale}/account`;
  const googleError = googleErrorKey(searchParams.get("error"));
  const [serverError, setServerError] = useState<string | null>(null);
  // Ids that tie each error and hint to its input (read out with the field).
  const uid = useId();
  const ids = {
    firstName: `${uid}-first-name-error`,
    lastName: `${uid}-last-name-error`,
    email: `${uid}-email-error`,
    password: `${uid}-password-error`,
    hint: `${uid}-password-hint`,
  };
  // Set by the reset-password page once the new password is saved.
  const passwordReset = mode === "sign-in" && searchParams.get("reset") === "done";

  // An emailed link (confirmation, address change) opened while signed out, or too old
  // (emailLinkRefusal, src/lib/auth.ts).
  const link = searchParams.get("link");
  const linkNotice =
    link === "signIn" ? "linkNeedsSignIn" : link === "outdated" ? "linkOutdated" : null;

  const isSignUp = mode === "sign-up";
  // Sent by the booking page: the chosen car and dates wait in `next`.
  const bookingPending = /^\/[a-z]{2}\/book\//.test(destination);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schemaFor(isSignUp)),
    defaultValues: { firstName: "", lastName: "", email: "", password: "" },
  });

  async function onSubmit(values: Values) {
    setServerError(null);
    const { data, error } = isSignUp
      ? await authClient.signUp.email({
          name: joinPersonName(values.firstName, values.lastName),
          email: values.email,
          password: values.password,
          locale,
          // Where the confirmation link of the welcome email lands (signed in, see auth.ts).
          callbackURL: `/${locale}/account/profile`,
        })
      : await authClient.signIn.email({ email: values.email, password: values.password });

    if (error) {
      // 429: the rate limit (src/lib/auth.ts), not a wrong password.
      const key =
        error.status === 429 ? "tooManyAttempts" : isSignUp ? "signUpFailed" : "invalidCredentials";
      setServerError(t(key));
      return;
    }
    // Two-factor account: password accepted, the code is asked on the next page.
    if (needsSecondFactor(data)) return router.push(twoFactorPath(locale, requested || null, data));
    // A full page load, not router.push: links prefetched while signed out (footer, tab bar)
    // hold a cached "go to sign-in" redirect that a client navigation would replay.
    // Same-site paths only (safeRedirectPath, homePath). Staff land in the back office.
    window.location.assign(
      landingPath(requested, locale, data && "user" in data ? data.user : null),
    );
  }

  // No automatic passkey request on page load (conditional mediation): on Windows it opened the
  // system passkey dialog at every visit or focus of the email field. A passkey is only asked
  // for when the person presses "Sign in with a passkey".

  /** Device prompt (fingerprint, face, PIN), no password; strong enough for the back office. */
  async function signInWithPasskey() {
    setServerError(null);
    const result = await authClient.signIn.passkey();
    // Cancelling the device prompt also lands here: a calm message, not an alarm.
    if (!result || result.error) return setServerError(t("passkeyFailed"));
    const user = (result.data as { user?: unknown } | null | undefined)?.user;
    window.location.assign(landingPath(requested, locale, user));
  }

  async function signInWithGoogle() {
    setServerError(null);
    // Full-page redirect to Google, then back to /api/auth/callback/google.
    await authClient.signIn.social({
      provider: "google",
      callbackURL: destination,
      // Back to this page with ?error=…; keep `next` so a retry still lands right.
      errorCallbackURL: `/${locale}/${mode}?next=${encodeURIComponent(destination)}`,
    });
  }

  const fieldError = (id: string, key?: string) =>
    key ? (
      <p id={id} className="text-danger text-sm">
        {t(key as "invalidEmail")}
      </p>
    ) : null;
  const describedBy = (...list: (string | false | undefined)[]) =>
    list.filter(Boolean).join(" ") || undefined;

  return (
    <div className="max-w-sm space-y-6">
      {passwordReset && (
        <p role="status" className="bg-surface rounded-card p-3">
          {t("resetDone")}
        </p>
      )}
      {linkNotice && (
        <p role="status" className="bg-surface rounded-card p-3">
          {t(linkNotice)}
        </p>
      )}
      {bookingPending && (
        <p role="note" className="bg-surface border-accent rounded-card border-l-4 p-3 text-sm">
          {t(isSignUp ? "bookingKeptSignUp" : "bookingKeptSignIn")}
        </p>
      )}
      {googleError && (
        <p role="alert" className="text-danger text-sm">
          {t(googleError)}
        </p>
      )}

      {/* Other ways in first (Google, then a passkey), then the email form. */}
      {googleEnabled && (
        <button
          type="button"
          onClick={signInWithGoogle}
          className="border-field bg-field-background rounded-control hover:border-foreground flex min-h-12 w-full items-center justify-center gap-3 border px-4 transition-colors"
        >
          <GoogleLogo />
          {t("continueWithGoogle")}
        </button>
      )}
      {!isSignUp && (
        <button
          type="button"
          onClick={signInWithPasskey}
          className="border-field bg-field-background rounded-control hover:border-foreground flex min-h-12 w-full items-center justify-center gap-3 border px-4 transition-colors"
        >
          <PasskeyIcon />
          {t("signInWithPasskey")}
        </button>
      )}

      {(googleEnabled || !isSignUp) && (
        <p className="text-muted flex items-center gap-3 text-sm uppercase before:h-px before:flex-1 before:bg-current after:h-px after:flex-1 after:bg-current">
          {t("or")}
        </p>
      )}

      {/* A new attempt clears the previous server answer, even when a field stops it. */}
      <form
        onSubmit={handleSubmit(onSubmit, () => setServerError(null))}
        className="space-y-4"
        noValidate
      >
        {isSignUp && (
          <div className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ["firstName", "given-name"],
                ["lastName", "family-name"],
              ] as const
            ).map(([field, autoComplete]) => (
              <div key={field} className="space-y-1">
                <label className={FIELD}>
                  <span className={FIELD_LABEL}>{t(field)}</span>
                  <input
                    {...register(field)}
                    autoComplete={autoComplete}
                    aria-required="true"
                    aria-invalid={errors[field] ? true : undefined}
                    aria-describedby={describedBy(errors[field] && ids[field])}
                    className={FIELD_CONTROL}
                  />
                </label>
                {fieldError(ids[field], errors[field]?.message)}
              </div>
            ))}
          </div>
        )}
        <div className="space-y-1">
          <label className={FIELD}>
            <span className={FIELD_LABEL}>{t("email")}</span>
            <input
              {...register("email")}
              type="email"
              aria-required="true"
              autoComplete="email"
              spellCheck={false}
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={describedBy(errors.email && ids.email)}
              className={FIELD_CONTROL}
            />
          </label>
          {fieldError(ids.email, errors.email?.message)}
        </div>
        <PasswordField
          {...register("password")}
          label={t("password")}
          aria-required="true"
          autoComplete={isSignUp ? "new-password" : "current-password"}
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={describedBy(isSignUp && ids.hint, errors.password && ids.password)}
          below={
            <>
              {isSignUp && (
                <p id={ids.hint} className="text-muted text-sm">
                  {t("passwordHint")}
                </p>
              )}
              {fieldError(ids.password, errors.password?.message)}
              {!isSignUp && (
                <Link
                  href="/forgot-password"
                  className="text-link block w-fit py-1 text-sm underline"
                >
                  {t("forgotPassword")}
                </Link>
              )}
            </>
          }
        />

        <p role="alert" className="text-danger text-sm empty:hidden">
          {serverError}
        </p>
        {isSignUp && <p className="text-muted text-sm">{t.rich("privacyNotice", legalTags)}</p>}

        <button
          type="submit"
          disabled={isSubmitting}
          aria-busy={isSubmitting}
          className={`${BUTTON_PRIMARY} w-full`}
        >
          {isSubmitting ? t("submitting") : t(isSignUp ? "submitSignUp" : "submitSignIn")}
        </button>

        <p className="text-sm">
          {t(isSignUp ? "haveAccount" : "noAccount")}{" "}
          {/* Keeps ?next=: a visitor sent here by the booking page must land back on it after
              creating the account, with the same car and dates. */}
          <Link
            href={{
              pathname: isSignUp ? "/sign-in" : "/sign-up",
              query: searchParams.get("next") ? { next: destination } : {},
            }}
            className="text-link underline"
          >
            {t(isSignUp ? "submitSignIn" : "submitSignUp")}
          </Link>
        </p>
      </form>
    </div>
  );
}

/** Key outline: the usual sign for a passkey. Decorative, the button says it in words. */
function PasskeyIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="8" cy="15" r="4" />
      <path d="m10.85 12.15 8.65-8.65M18 5l2 2M15 8l2 2" />
    </svg>
  );
}

/** Official multicolour "G": Google's branding rules require it unchanged. */
function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}
