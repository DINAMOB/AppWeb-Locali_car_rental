import { useTranslations } from "next-intl";

export function Loading() {
  const t = useTranslations("Common");
  return <p className="text-muted text-sm">{t("loading")}</p>;
}
