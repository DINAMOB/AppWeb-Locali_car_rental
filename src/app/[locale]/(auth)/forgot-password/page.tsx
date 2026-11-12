import { getTranslations } from "next-intl/server";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export async function generateMetadata() {
  const t = await getTranslations("Auth");
  return { title: t("forgotTitle") };
}

export default async function ForgotPasswordPage() {
  const t = await getTranslations("Auth");
  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("forgotTitle")}</h1>
      <ForgotPasswordForm />
    </section>
  );
}
