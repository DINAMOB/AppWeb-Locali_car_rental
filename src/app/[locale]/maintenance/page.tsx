import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { Suspense } from "react";
import { DESCRIPTION, PAGE_TITLE } from "@/components/ui";
import { getLegalInfo } from "@/server/legal-documents";

export async function generateMetadata() {
  const t = await getTranslations("Maintenance");
  return { title: t("title"), robots: { index: false } };
}

// Shown instead of every public and customer page while the owner has switched maintenance on
// (src/proxy.ts rewrites to it, with a 503). Staff keep the back office.
export default function MaintenancePage() {
  const t = useTranslations("Maintenance");
  return (
    <section className="mx-auto max-w-prose space-y-4 py-12 text-center">
      <h1 className={PAGE_TITLE}>{t("title")}</h1>
      <p className={`${DESCRIPTION} mx-auto`}>{t("body")}</p>
      <Suspense fallback={null}>
        <Contact />
      </Suspense>
    </section>
  );
}

async function Contact() {
  await connection();
  const [t, info] = await Promise.all([getTranslations("Maintenance"), getLegalInfo()]);
  if (!info.phone) return null;
  return (
    <p className="font-medium">
      {t("contact")}{" "}
      <a href={`tel:${info.phone.replace(/\s+/g, "")}`} className="text-link underline">
        {info.phone}
      </a>
    </p>
  );
}
