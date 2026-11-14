import { getTranslations } from "next-intl/server";
import { PAGE_TITLE } from "@/components/ui";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export async function generateMetadata() {
  const t = await getTranslations("Auth");
  return { title: t("forgotTitle") };
}

export default async function ForgotPasswordPage() {
  const t = await getTranslations("Auth");
  return (
    <section className="space-y-6">
      <h1 className={PAGE_TITLE}>{t("forgotTitle")}</h1>
      <ForgotPasswordForm />
    </section>
  );
}
