import { getTranslations } from "next-intl/server";
import { PAGE_TITLE } from "@/components/ui";
import { Suspense } from "react";
import { TwoFactorForm } from "@/components/auth/two-factor-form";
import { isEmailCodeEnabled } from "@/lib/auth";

export async function generateMetadata() {
  const t = await getTranslations("Auth");
  return { title: t("twoFactorTitle") };
}

/** Reached from the sign-in form when the account has two-factor authentication on. */
export default async function TwoFactorPage() {
  const t = await getTranslations("Auth");
  return (
    <section className="space-y-6">
      <h1 className={PAGE_TITLE}>{t("twoFactorTitle")}</h1>
      {/* The form reads ?next= from the URL: request data, hence Suspense. */}
      <Suspense>
        <TwoFactorForm emailCodeEnabled={isEmailCodeEnabled} />
      </Suspense>
    </section>
  );
}
