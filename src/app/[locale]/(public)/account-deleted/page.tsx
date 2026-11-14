import { useTranslations } from "next-intl";
import { PAGE_TITLE } from "@/components/ui";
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
    <div className="space-y-4">
      <h1 className={PAGE_TITLE}>{t("doneTitle")}</h1>
      <p>{t("doneText")}</p>
      <Link href="/" className="text-link underline">
        {t("backHome")}
      </Link>
    </div>
  );
}
