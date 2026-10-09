import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth/auth-form";
import { isGoogleEnabled } from "@/lib/auth";

export async function generateMetadata() {
  const t = await getTranslations("Auth");
  return { title: t("signInTitle") };
}

export default async function SignInPage() {
  const t = await getTranslations("Auth");
  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("signInTitle")}</h1>
      {/* The form reads ?next= from the URL: request data, hence Suspense. */}
      <Suspense>
        <AuthForm mode="sign-in" googleEnabled={isGoogleEnabled} />
      </Suspense>
    </section>
  );
}
