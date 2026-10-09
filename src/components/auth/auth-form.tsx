"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { legalTags } from "@/components/legal-page";
import { Link } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { safeRedirectPath } from "@/lib/safe-redirect";

type Mode = "sign-in" | "sign-up";

// Error messages are translation keys, resolved at render time.
const schemaFor = (requireName: boolean) =>
  z
    .object({
      name: z.string().trim(),
      email: z.email("invalidEmail"),
      password: z.string().min(8, "passwordTooShort"),
    })
    .refine((v) => !requireName || v.name.length > 0, { message: "nameRequired", path: ["name"] });
type Values = z.infer<ReturnType<typeof schemaFor>>;

/** ?error= codes Better Auth appends when Google sign-in fails. */
const googleErrorKey = (code: string | null) =>
  !code ? null : code === "account_not_linked" ? "googleAccountNotLinked" : "googleFailed";

export function AuthForm({ mode, googleEnabled }: { mode: Mode; googleEnabled: boolean }) {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const destination = safeRedirectPath(searchParams.get("next"), `/${locale}/account`);
  const googleError = googleErrorKey(searchParams.get("error"));
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const passwordId = useId();

  const isSignUp = mode === "sign-up";
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schemaFor(isSignUp)),
    defaultValues: { name: "", email: "", password: "" },
  });

  async function onSubmit(values: Values) {
    setServerError(null);
    const { error } = isSignUp
      ? await authClient.signUp.email({ ...values, locale })
      : await authClient.signIn.email({ email: values.email, password: values.password });

    if (error) {
      setServerError(t(isSignUp ? "signUpFailed" : "invalidCredentials"));
      return;
    }
    // `destination` already carries its locale prefix, so plain next/navigation is used here.
    router.push(destination);
    router.refresh();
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

  const fieldError = (key?: string) =>
    key ? <p className="text-danger text-sm">{t(key as "invalidEmail")}</p> : null;

  return (
    <div className="max-w-sm space-y-6">
      {googleError && (
        <p role="alert" className="text-danger text-sm">
          {t(googleError)}
        </p>
      )}

      {googleEnabled && (
        <>
          <button
            type="button"
            onClick={signInWithGoogle}
            className="border-field bg-field-background flex min-h-12 w-full items-center justify-center gap-3 rounded border px-4"
          >
            <GoogleLogo />
            {t("continueWithGoogle")}
          </button>
          <p className="text-muted flex items-center gap-3 text-xs uppercase before:h-px before:flex-1 before:bg-current after:h-px after:flex-1 after:bg-current">
            {t("or")}
          </p>
        </>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {isSignUp && (
          <label className="block space-y-1">
            <span>{t("name")}</span>
            <input
              {...register("name")}
              autoComplete="name"
              className="border-field bg-field-background w-full rounded border px-3 py-2"
            />
            {fieldError(errors.name?.message)}
          </label>
        )}
        <label className="block space-y-1">
          <span>{t("email")}</span>
          <input
            {...register("email")}
            type="email"
            autoComplete="email"
            className="border-field bg-field-background w-full rounded border px-3 py-2"
          />
          {fieldError(errors.email?.message)}
        </label>
        {/* Not wrapped in <label>: the show/hide button may not live inside one. */}
        <div className="space-y-1">
          <label htmlFor={passwordId} className="block">
            {t("password")}
          </label>
          <div className="relative">
            <input
              {...register("password")}
              id={passwordId}
              type={showPassword ? "text" : "password"}
              autoComplete={isSignUp ? "new-password" : "current-password"}
              className="border-field bg-field-background w-full rounded border py-2 pr-12 pl-3"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-pressed={showPassword}
              aria-label={t(showPassword ? "hidePassword" : "showPassword")}
              title={t(showPassword ? "hidePassword" : "showPassword")}
              className="text-muted hover:text-foreground focus-visible:ring-accent absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded focus-visible:ring-4 focus-visible:outline-none"
            >
              <EyeIcon crossed={showPassword} />
            </button>
          </div>
          {isSignUp && <p className="text-muted text-sm">{t("passwordHint")}</p>}
          {fieldError(errors.password?.message)}
        </div>

        {serverError && <p className="text-danger text-sm">{serverError}</p>}
        {isSignUp && <p className="text-muted text-sm">{t.rich("privacyNotice", legalTags)}</p>}

        <button
          type="submit"
          disabled={isSubmitting}
          className="bg-primary text-primary-foreground w-full rounded px-4 py-2 disabled:opacity-50"
        >
          {t(isSignUp ? "submitSignUp" : "submitSignIn")}
        </button>

        <p className="text-sm">
          {t(isSignUp ? "haveAccount" : "noAccount")}{" "}
          <Link href={isSignUp ? "/sign-in" : "/sign-up"} className="text-link underline">
            {t(isSignUp ? "submitSignIn" : "submitSignUp")}
          </Link>
        </p>
      </form>
    </div>
  );
}

/** Eye (password hidden, click to show) or crossed eye (shown, click to hide). */
function EyeIcon({ crossed }: { crossed: boolean }) {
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
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {crossed && <path d="M3 3l18 18" />}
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
