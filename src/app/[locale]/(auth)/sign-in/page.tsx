import { getTranslations } from "next-intl/server";
import { PAGE_TITLE } from "@/components/ui";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth/auth-form";
import { TestAccounts } from "@/components/auth/test-accounts";
import { isGoogleEnabled } from "@/lib/auth";
import { env } from "@/lib/env";
import { TEST_ACCOUNTS, TEST_PASSWORD } from "@/lib/test-accounts";

export async function generateMetadata() {
  const t = await getTranslations("Auth");
  return { title: t("signInTitle") };
}

export default async function SignInPage() {
  const t = await getTranslations("Auth");
  return (
    <section className="space-y-6">
      <h1 className={PAGE_TITLE}>{t("signInTitle")}</h1>
      {/* The form reads ?next= from the URL: request data, hence Suspense. */}
      <Suspense>
        <AuthForm mode="sign-in" googleEnabled={isGoogleEnabled} />
      </Suspense>
      {/* Seeded accounts: the credentials never reach a production page. */}
      {env.NODE_ENV === "development" && (
        <TestAccounts accounts={TEST_ACCOUNTS} password={TEST_PASSWORD} />
      )}
    </section>
  );
}
