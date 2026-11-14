import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

export async function generateMetadata() {
  const t = await getTranslations("NotFound");
  return { title: t("title") };
}

// Unknown paths under a valid locale render the localized not-found page.
export default function CatchAll() {
  notFound();
}
