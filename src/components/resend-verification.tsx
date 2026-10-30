"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

/** Sends the confirmation email again (link lost, expired after one hour…). */
export function ResendVerification({ email }: { email: string }) {
  const t = useTranslations("Account");
  const locale = useLocale();
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");

  if (state === "sent") return <p role="status">{t("verificationSent")}</p>;

  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={state === "sending"}
        onClick={async () => {
          setState("sending");
          const { error } = await authClient.sendVerificationEmail({
            email,
            callbackURL: `/${locale}/account/profile`,
          });
          setState(error ? "failed" : "sent");
        }}
        className="text-link underline disabled:cursor-wait"
      >
        {t("resendVerification")}
      </button>
      {state === "failed" && (
        <p role="alert" className="text-danger text-sm">
          {t("verificationFailed")}
        </p>
      )}
    </div>
  );
}
