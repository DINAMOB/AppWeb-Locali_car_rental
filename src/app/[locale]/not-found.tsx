import { useTranslations } from "next-intl";
import { BUTTON_PRIMARY } from "@/components/ui";
import { Link } from "@/i18n/navigation";

export default function NotFound() {
  const t = useTranslations("NotFound");
  return (
    <div className="mx-auto max-w-2xl space-y-8 py-8 md:py-16">
      {/* A big 404 in the showroom capitals, as decoration: the title says it in words. */}
      <p aria-hidden="true" className="font-display text-link text-[clamp(5rem,3rem+8vw,10rem)]">
        404
      </p>
      <h1 className="text-[clamp(2.5rem,1.7rem+2.6vw,4rem)]">{t("title")}</h1>
      <Link href="/" className={BUTTON_PRIMARY}>
        {t("back")}
      </Link>
    </div>
  );
}
