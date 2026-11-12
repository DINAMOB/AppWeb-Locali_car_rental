"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { BUTTON_PRIMARY } from "./ui";

/**
 * Submit button of a Server Action form rendered by a Server Component: disabled while the
 * action runs, so a double click cannot start two Stripe sessions or send two requests.
 */
export function SubmitButton({ children }: { children: ReactNode }) {
  const t = useTranslations("Common");
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_PRIMARY}>
      {pending ? t("loading") : children}
    </button>
  );
}
