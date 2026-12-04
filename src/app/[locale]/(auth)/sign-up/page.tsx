import { getTranslations } from "next-intl/server";
import { PAGE_TITLE } from "@/components/ui";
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
      {/* Reads ?next= in the browser (useLocationSearch): part of the static HTML. */}
      <AuthForm mode="sign-up" googleEnabled={isGoogleEnabled} />
    </section>
  );
}
