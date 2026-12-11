import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { SectionHead } from "./section-head";

/**
 * Opening of every customer-account page: the same head as the public pages (rule, small
 * "My account" label, condensed title), so the account reads as part of the site.
 */
export async function AccountPageHead({ title, intro }: { title: ReactNode; intro?: ReactNode }) {
  const t = await getTranslations("Account");
  return <SectionHead as="h1" compact label={t("title")} title={title} intro={intro} />;
}
