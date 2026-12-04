import { useTranslations } from "next-intl";
import { BUTTON_PRIMARY } from "@/components/ui";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

export async function generateMetadata() {
  const t = await getTranslations("Account.deleteAccount");
  return { title: t("doneTitle") };
}

// Landing page after deleteAccountAction; the visitor is already signed out.
export default function AccountDeletedPage() {
  const t = useTranslations("Account.deleteAccount");
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-8 md:py-16">
      <h1 className="text-[clamp(2.5rem,1.7rem+2.6vw,4rem)]">{t("doneTitle")}</h1>
      <p className="text-muted max-w-prose text-lg">{t("doneText")}</p>
      <Link href="/" className={BUTTON_PRIMARY}>
        {t("backHome")}
      </Link>
    </div>
  );
}
