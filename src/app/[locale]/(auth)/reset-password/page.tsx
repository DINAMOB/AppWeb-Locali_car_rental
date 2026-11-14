import { getTranslations } from "next-intl/server";
import { PAGE_TITLE } from "@/components/ui";
import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

export async function generateMetadata() {
  const t = await getTranslations("Auth");
  return { title: t("resetTitle") };
}

export default async function ResetPasswordPage() {
  const t = await getTranslations("Auth");
  return (
    <section className="space-y-6">
      <h1 className={PAGE_TITLE}>{t("resetTitle")}</h1>
      {/* The form reads ?token= from the URL: request data, hence Suspense. */}
      <Suspense>
        <ResetPasswordForm />
      </Suspense>
    </section>
  );
}
