import { getTranslations } from "next-intl/server";
import { PAGE_TITLE } from "@/components/ui";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth/auth-form";
import { isGoogleEnabled } from "@/lib/auth";

export async function generateMetadata() {
  const t = await getTranslations("Auth");
  return { title: t("signUpTitle") };
}

export default async function SignUpPage() {
  const t = await getTranslations("Auth");
  return (
    <section className="space-y-6">
      <h1 className={PAGE_TITLE}>{t("signUpTitle")}</h1>
      <Suspense>
        <AuthForm mode="sign-up" googleEnabled={isGoogleEnabled} />
      </Suspense>
    </section>
  );
}
