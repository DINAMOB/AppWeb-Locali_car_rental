import { useTranslations } from "next-intl";
import { PAGE_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";

export default function NotFound() {
  const t = useTranslations("NotFound");
  return (
    <div className="space-y-4">
      <h1 className={PAGE_TITLE}>{t("title")}</h1>
      <Link href="/" className="text-link inline-block py-1 underline">
        {t("back")}
      </Link>
    </div>
  );
}
